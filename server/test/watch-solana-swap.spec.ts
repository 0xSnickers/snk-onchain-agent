import { PUMP_AMM } from "../src/modules/watch/watch-solana-swap";
import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import {
  pumpFixture,
  owner,
  base,
  quote,
  base58,
  tokenProgram,
} from "./watch-swap.fixture";
const parse = (tx = pumpFixture()) =>
  parseSolana(tx, owner, "fixture-signature");
const transfersOnly = (tx: ReturnType<typeof pumpFixture>) =>
  expect(parse(tx).every((e) => e.direction === "TRANSFER")).toBe(true);
describe("PumpSwap instruction + scoped token CPI evidence", () => {
  it.each([false, true])(
    "proves both asset legs with signed wallet quantities (sell=%s)",
    (sell) => {
      const result = parse(pumpFixture(sell));
      expect(result).toEqual([
        expect.objectContaining({
          tokenAddress: base,
          amountRaw: sell ? "-100" : "100",
          direction: sell ? "SELL" : "BUY",
          source: "SOLANA_RPC_PUMPSWAP_SWAP",
        }),
        expect.objectContaining({
          tokenAddress: quote,
          amountRaw: sell ? "200" : "-200",
          direction: sell ? "BUY" : "SELL",
        }),
      ]);
    },
  );
  it("supports exact_quote_in discriminator and unparsed legacy SPL transfers", () => {
    const tx = pumpFixture();
    const bytes = Buffer.alloc(25);
    Buffer.from([198, 46, 21, 82, 180, 217, 232, 112]).copy(bytes);
    bytes.writeBigUInt64LE(200n, 8);
    tx.transaction.message.instructions[0].data = base58(bytes);
    for (const i of tx.meta!.innerInstructions![0].instructions) {
      i.parsed!.type = "transfer";
      i.parsed!.info!.amount = i.parsed!.info!.tokenAmount!.amount;
      delete i.parsed!.info!.tokenAmount;
      delete i.parsed!.info!.mint;
    }
    expect(parse(tx).map((e) => e.direction)).toEqual(["BUY", "SELL"]);
  });
  it.each([
    "program",
    "discriminator",
    "oneLeg",
    "owner",
    "mint",
    "tokenProgram",
    "depth",
    "signer",
    "accounts",
    "netOnly",
  ])("rejects insufficient evidence: %s", (variant) => {
    const tx = pumpFixture(),
      i = tx.transaction.message.instructions[0],
      child = tx.meta!.innerInstructions![0].instructions;
    if (variant === "program") i.programId = "unknown";
    if (variant === "discriminator") i.data = base58(Buffer.alloc(25));
    if (variant === "oneLeg") child.pop();
    if (variant === "owner") tx.meta!.postTokenBalances![0].owner = "other";
    if (variant === "mint") child[0].parsed!.info!.mint = quote;
    if (variant === "tokenProgram") child[0].programId = "fake-token";
    if (variant === "depth") child[0].stackHeight = null;
    if (variant === "signer")
      tx.transaction.message.accountKeys![1].signer = false;
    if (variant === "accounts") i.accounts![1] = "other";
    if (variant === "netOnly") tx.transaction.message.instructions = [];
    transfersOnly(tx);
  });
  it("does not borrow sibling CPI transfers; supports a verified nested swap", () => {
    const tx = pumpFixture(),
      swap = tx.transaction.message.instructions[0];
    const inner = tx.meta!.innerInstructions![0].instructions;
    inner.forEach((i) => (i.stackHeight = 3));
    swap.stackHeight = 2;
    tx.meta!.logMessages = [
      `Program 11111111111111111111111111111111 invoke [1]`,
      `Program ${PUMP_AMM} invoke [2]`,
      `Program ${PUMP_AMM} success`,
      `Program 11111111111111111111111111111111 success`,
    ];
    tx.transaction.message.instructions = [{ programId: "aggregator" }];
    tx.meta!.innerInstructions![0].instructions = [swap, ...inner];
    expect(parse(tx).map((e) => e.direction)).toEqual(["BUY", "SELL"]);
    tx.meta!.logMessages = [
      `Program 11111111111111111111111111111111 invoke [1]`,
      `Program ${PUMP_AMM} invoke [2]`,
      `Program ${PUMP_AMM} failed: custom program error`,
      `Program 11111111111111111111111111111111 success`,
    ];
    transfersOnly(tx);
    tx.meta!.logMessages = [
      `Program 11111111111111111111111111111111 invoke [1]`,
      `Program ${PUMP_AMM} invoke [2]`,
      `Program ${PUMP_AMM} success`,
      `Program 11111111111111111111111111111111 success`,
    ];
    tx.meta!.logMessages![2] = `Program ${PUMP_AMM} success`;
    tx.meta!.logMessages![3] =
      "Program 11111111111111111111111111111111 failed: ancestor rollback";
    transfersOnly(tx);
    tx.meta!.logMessages![3] =
      "Program 11111111111111111111111111111111 success";
    tx.meta!.innerInstructions![0].instructions.splice(1, 0, {
      programId: "unrelated",
      stackHeight: 2,
    });
    transfersOnly(tx);
  });
  it("keeps unrelated assets and native wrapping transfers honest, preserves wallet net amounts", () => {
    const tx = pumpFixture();
    tx.meta!.postTokenBalances![0].uiTokenAmount.amount = "150"; // +50 unrelated receipt, quantity remains observed net.
    tx.meta!.postTokenBalances!.push({
      accountIndex: 0,
      owner,
      mint: "unrelated",
      uiTokenAmount: { amount: "7", decimals: 0 },
    });
    tx.transaction.message.instructions.push({
      programId: "11111111111111111111111111111111",
      parsed: {
        type: "transfer",
        info: { source: owner, destination: "user-quote", lamports: 200 },
      },
    });
    expect(parse(tx).map((e) => [e.amountRaw, e.direction])).toEqual([
      ["150", "BUY"],
      ["-200", "SELL"],
      ["7", "TRANSFER"],
      ["-200", "TRANSFER"],
    ]);
  });
  it("proves a newly initialized/closed quote account without inventing a WSOL balance event", () => {
    const tx = pumpFixture();
    tx.meta!.preTokenBalances!.pop();
    tx.meta!.postTokenBalances!.pop();
    tx.transaction.message.instructions.unshift({
      programId: tokenProgram,
      parsed: {
        type: "initializeAccount3",
        info: { account: "user-quote", mint: quote, owner },
      },
    });
    tx.meta!.innerInstructions![0].index = 1;
    expect(parse(tx)).toEqual([
      expect.objectContaining({
        tokenAddress: base,
        direction: "BUY",
        amountRaw: "100",
      }),
    ]);
  });
  it("failed swaps produce no events and reversed observed signs do not get relabeled", () => {
    const tx = pumpFixture();
    tx.meta!.err = { InstructionError: [0, 1] };
    expect(parse(tx)).toEqual([]);
    const reversed = pumpFixture();
    [reversed.meta!.preTokenBalances, reversed.meta!.postTokenBalances] = [
      reversed.meta!.postTokenBalances,
      reversed.meta!.preTokenBalances,
    ];
    transfersOnly(reversed);
  });
});
