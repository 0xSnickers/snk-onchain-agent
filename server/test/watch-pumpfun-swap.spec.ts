import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import {
  pumpfunData,
  PUMP_BONDING,
} from "../src/modules/watch/watch-pumpfun-swap";
import { base58, owner, base, quote, tokenProgram } from "./watch-swap.fixture";
import {
  bondingFixture,
  dividendFixture,
  refreshBondingLogs,
  instructionIdl,
  bondingIdl,
  type BondingVariant,
} from "./watch-pumpfun.fixture";
const parse = (tx = bondingFixture()) =>
  parseSolana(tx, owner, "synthetic-bonding-signature");
const transfersOnly = (tx: ReturnType<typeof bondingFixture>) => {
  const result = parse(tx);
  expect(result.length).toBeGreaterThan(0);
  expect(result.every((e) => e.direction === "TRANSFER")).toBe(true);
};
describe("Pump.fun official bonding instruction + committed direct SPL legs", () => {
  it.each<BondingVariant>([
    "buy_v2",
    "buy_v3",
    "buy_exact_quote_in_v2",
    "buy_exact_quote_in_v3",
    "sell_v2",
    "sell_v3",
  ])("proves %s using official discriminator and slots", (variant) => {
    expect(bondingIdl.address).toBe(PUMP_BONDING);
    expect(bondingIdl.source).toContain(
      "pump-public-docs/blob/main/idl/pump.json",
    );
    const tx = bondingFixture(variant),
      idl = instructionIdl(variant);
    const sell = variant.startsWith("sell");
    expect(idl.accounts.find((a) => a.name === "user")?.signer).toBe(true);
    expect(
      pumpfunData(tx.transaction.message.instructions[0].data)!.length,
    ).toBe(sell ? 24 : 25);
    expect(parse(tx)).toEqual([
      expect.objectContaining({
        tokenAddress: base,
        amountRaw: sell ? "-100" : "100",
        direction: sell ? "SELL" : "BUY",
        source: "SOLANA_RPC_PUMPFUN_BONDING_SWAP",
      }),
      expect.objectContaining({
        tokenAddress: quote,
        amountRaw: sell ? "200" : "-200",
        direction: sell ? "BUY" : "SELL",
        source: "SOLANA_RPC_PUMPFUN_BONDING_SWAP",
      }),
    ]);
  });
  it.each([
    [7, 13],
    [8, 21],
  ] as const)(
    "keeps inventory-shaped %s-holder dividend TRANSFER, observer slot %s",
    (count, slot) => {
      const tx = dividendFixture(count, slot),
        top = tx.transaction.message.instructions[0];
      expect(top.accounts).toHaveLength(count * 2 + 11);
      expect(top.accounts![slot]).toBe(owner);
      expect(
        tx.transaction.message.accountKeys!.find((k) => k.pubkey === owner)
          ?.signer,
      ).toBe(false);
      expect(pumpfunData(top.data)!.subarray(0, 8).toString("hex")).toBe(
        "623691610246ad2b",
      );
      expect(pumpfunData(top.data)).toHaveLength(count === 7 ? 68 : 76);
      expect(
        pumpfunData(tx.meta!.innerInstructions![0].instructions[1].data),
      ).toHaveLength(104);
      expect(parse(tx)).toEqual([
        expect.objectContaining({
          tokenAddress: quote,
          amountRaw: "100",
          direction: "TRANSFER",
          source: "SOLANA_RPC_TOKEN_BALANCE_DELTA",
        }),
      ]);
      // Even adding a signature does not turn a fee instruction into a buy.
      tx.transaction.message.accountKeys!.find(
        (k) => k.pubkey === owner,
      )!.signer = true;
      transfersOnly(tx);
    },
  );
  it.each([
    "program",
    "unknown",
    "classicBuy",
    "eventOnly",
    "badData",
    "short",
    "long",
    "partial",
    "zero",
    "self",
    "userSlot",
    "system",
    "signer",
    "poolOwner",
    "ownerConflict",
    "mint",
    "sameMint",
    "tokenProgram",
    "missingBalances",
    "oneLeg",
    "netOnly",
    "wrongSign",
    "wrongAmount",
    "slippage",
    "wrongPool",
    "missingDepth",
    "deeperLeg",
    "missingLogs",
    "truncatedLogs",
    "fakeSuccess",
    "childFailed",
    "traceMismatch",
  ])("rejects insufficient evidence: %s", (variant) => {
    const tx = bondingFixture(),
      top = tx.transaction.message.instructions[0];
    const meta = tx.meta!,
      children = meta.innerInstructions![0].instructions;
    let bytes = pumpfunData(top.data)!;
    if (variant === "program") top.programId = tokenProgram;
    if (variant === "unknown") Buffer.alloc(8).copy(bytes);
    if (variant === "classicBuy")
      Buffer.from("66063d1201daebea", "hex").copy(bytes);
    if (variant === "eventOnly")
      Buffer.from("e445a52e51cb9a1d", "hex").copy(bytes);
    if (variant === "badData") top.data = "0invalid";
    if (variant === "short") bytes = bytes.subarray(0, 24);
    if (variant === "long") bytes = Buffer.concat([bytes, Buffer.from([0])]);
    if (variant === "partial") bytes[24] = 1;
    if (variant === "zero") bytes.writeBigUInt64LE(0n, 8);
    if (variant === "self") top.accounts![16] = "wrong";
    if (variant === "userSlot") top.accounts![8] = "other";
    if (variant === "system") top.accounts![14] = tokenProgram;
    if (variant === "signer")
      tx.transaction.message.accountKeys!.find(
        (k) => k.pubkey === owner,
      )!.signer = false;
    if (variant === "poolOwner") meta.preTokenBalances![2].owner = "other";
    if (variant === "ownerConflict") meta.postTokenBalances![0].owner = "other";
    if (variant === "mint") children[0].parsed!.info!.mint = quote;
    if (variant === "sameMint") top.accounts![2] = base;
    if (variant === "tokenProgram") children[0].programId = PUMP_BONDING;
    if (variant === "missingBalances") {
      meta.preTokenBalances!.splice(2);
      meta.postTokenBalances!.splice(2);
    }
    if (variant === "oneLeg") children.pop();
    if (variant === "netOnly") {
      tx.transaction.message.instructions = [];
      meta.innerInstructions = [];
    }
    if (variant === "wrongSign")
      [meta.preTokenBalances, meta.postTokenBalances] = [
        meta.postTokenBalances,
        meta.preTokenBalances,
      ];
    if (variant === "wrongAmount")
      children[0].parsed!.info!.tokenAmount!.amount = "99";
    if (variant === "slippage") bytes.writeBigUInt64LE(199n, 16);
    if (variant === "wrongPool")
      children[1].parsed!.info!.destination = "unrelated-vault";
    if (variant === "missingDepth") children[0].stackHeight = null;
    if (variant === "deeperLeg") children[0].stackHeight = 3;
    if (!["badData"].includes(variant)) top.data = base58(bytes);
    if (["oneLeg", "program", "netOnly"].includes(variant))
      refreshBondingLogs(tx);
    if (variant === "missingLogs") meta.logMessages = [];
    if (variant === "truncatedLogs") meta.logMessages!.pop();
    if (variant === "fakeSuccess")
      meta.logMessages = [`Program log: Program ${PUMP_BONDING} success`];
    if (variant === "childFailed")
      meta.logMessages![2] = `Program ${tokenProgram} failed: caught error`;
    if (variant === "traceMismatch")
      meta.logMessages![1] = `Program ${PUMP_BONDING} invoke [2]`;
    transfersOnly(tx);
  });
  it.each<BondingVariant>([
    "buy_v2",
    "sell_v2",
    "buy_v3",
    "sell_v3",
    "buy_exact_quote_in_v2",
    "buy_exact_quote_in_v3",
  ])(
    "enforces quantity constraints and fixed account programs: %s",
    (variant) => {
      const tx = bondingFixture(variant),
        top = tx.transaction.message.instructions[0];
      const bytes = pumpfunData(top.data)!;
      // Too little quote budget, or too high minimum base/quote output.
      bytes.writeBigUInt64LE(variant.startsWith("buy_v") ? 199n : 201n, 16);
      top.data = base58(bytes);
      transfersOnly(tx);
      if (variant.endsWith("v2")) {
        const badProgram = bondingFixture(variant);
        badProgram.transaction.message.instructions[0].accounts![5] =
          "wrong-ata";
        transfersOnly(badProgram);
      }
    },
  );
  it("includes quote fees in input budget and never changes observed net quantities", () => {
    const tx = bondingFixture(),
      children = tx.meta!.innerInstructions![0].instructions;
    children.push({
      ...children[1],
      parsed: {
        type: "transferChecked",
        info: {
          ...children[1].parsed!.info,
          destination: "fee-ata",
          tokenAmount: { amount: "1" },
        },
      },
    });
    refreshBondingLogs(tx);
    transfersOnly(tx); // 201 > max cost 200, although the curve received only 200.
    const bytes = pumpfunData(tx.transaction.message.instructions[0].data)!;
    bytes.writeBigUInt64LE(201n, 16);
    tx.transaction.message.instructions[0].data = base58(bytes);
    tx.meta!.postTokenBalances![0].uiTokenAmount.amount = "150";
    expect(parse(tx).map((e) => [e.amountRaw, e.direction])).toEqual([
      ["150", "BUY"],
      ["-200", "SELL"],
    ]);
  });
  it("supports legacy token transfer CPI; never treats failed transactions as trades", () => {
    const tx = bondingFixture();
    for (const i of tx.meta!.innerInstructions![0].instructions) {
      i.parsed!.type = "transfer";
      i.parsed!.info!.amount = i.parsed!.info!.tokenAmount!.amount;
      delete i.parsed!.info!.tokenAmount;
      delete i.parsed!.info!.mint;
    }
    expect(parse(tx).map((e) => e.direction)).toEqual(["BUY", "SELL"]);
    tx.meta!.err = { InstructionError: [0, 1] };
    expect(parse(tx)).toEqual([]);
  });
  it("requires nested swap and every ancestor to commit, with no sibling leg borrowing", () => {
    const tx = bondingFixture(),
      swap = tx.transaction.message.instructions[0];
    const children = tx.meta!.innerInstructions![0].instructions;
    swap.stackHeight = 2;
    children.forEach((i) => (i.stackHeight = 3));
    const wrapper = "11111111111111111111111111111111";
    tx.transaction.message.instructions = [{ programId: wrapper }];
    tx.meta!.innerInstructions![0].instructions = [swap, ...children];
    refreshBondingLogs(tx);
    expect(parse(tx).map((e) => e.direction)).toEqual(["BUY", "SELL"]);
    for (const program of [PUMP_BONDING, wrapper]) {
      refreshBondingLogs(tx);
      const logs = tx.meta!.logMessages!;
      logs[logs.indexOf(`Program ${program} success`)] =
        `Program ${program} failed: caught rollback`;
      transfersOnly(tx);
    }
    children[1].stackHeight = 2; // sibling of swap, not a direct child.
    refreshBondingLogs(tx);
    transfersOnly(tx);
  });
  it("does not combine sibling swaps' one-sided legs or resolve opposite verified directions from net sign", () => {
    const tx = bondingFixture(),
      second = bondingFixture();
    tx.transaction.message.instructions.push(
      second.transaction.message.instructions[0],
    );
    tx.meta!.innerInstructions![0].instructions.pop();
    tx.meta!.innerInstructions!.push({
      index: 1,
      instructions: second.meta!.innerInstructions![0].instructions.slice(1),
    });
    refreshBondingLogs(tx);
    transfersOnly(tx);
    const both = bondingFixture(),
      sell = bondingFixture("sell_v3");
    both.transaction.message.instructions.push(
      sell.transaction.message.instructions[0],
    );
    both.meta!.innerInstructions!.push({
      index: 1,
      instructions: sell.meta!.innerInstructions![0].instructions,
    });
    refreshBondingLogs(both);
    transfersOnly(both);
  });
});
