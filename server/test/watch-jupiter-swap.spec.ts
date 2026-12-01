import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import { JUPITER } from "../src/modules/watch/watch-jupiter-swap";
import { pumpfunData } from "../src/modules/watch/watch-pumpfun-swap";
import { base58 } from "./watch-swap.fixture";
import { todayFixture, todayOwner } from "./watch-today.fixture";
const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
describe("Jupiter official RouteV2 committed CPI proof", () => {
  it("accepts non-fee-payer signer and preserves residual USDC net after later DepositForSwap", () => {
    const { tx, signature } = todayFixture("jupiter");
    expect(tx.transaction.message.accountKeys![0].pubkey).not.toBe(todayOwner);
    expect(tx.transaction.message.accountKeys![1]).toMatchObject({
      pubkey: todayOwner,
      signer: true,
    });
    const result = parseSolana(tx, todayOwner, signature);
    expect(
      result.map((e) => [e.logIndex, e.amountRaw, e.direction, e.source]),
    ).toEqual([
      [`token:${usdc}`, "251810878", "BUY", "SOLANA_RPC_JUPITER_ROUTE_SWAP"],
      ["native:1", "-177467301762", "SELL", "SOLANA_RPC_JUPITER_ROUTE_SWAP"],
    ]);
  });
  it.each([
    "missingCpi",
    "unsigned",
    "failed",
    "discriminator",
    "onlyBalances",
    "input",
    "slippage",
    "minOut",
    "owner",
    "mint",
    "program",
    "optionalDest",
    "self",
    "sourceSlot",
    "missingLogs",
    "caughtHop",
    "caughtRoute",
    "wrongPoolMint",
  ])("rejects insufficient RouteV2 evidence: %s", (variant) => {
    const { tx, signature } = todayFixture("jupiter");
    const route = tx.transaction.message.instructions.find(
      (i) => i.programId === JUPITER,
    )!;
    const bytes = pumpfunData(route.data)!;
    const group = tx.meta!.innerInstructions!.find(
      (g) => g.index === tx.transaction.message.instructions.indexOf(route),
    )!;
    if (variant === "missingCpi")
      group.instructions.find(
        (i) => i.parsed?.type === "transfer",
      )!.parsed!.info!.amount = "0";
    if (variant === "unsigned")
      tx.transaction.message.accountKeys![1].signer = false;
    if (variant === "failed") tx.meta!.err = { failed: true };
    if (variant === "discriminator") bytes[0] = 0;
    if (variant === "onlyBalances") {
      tx.transaction.message.instructions = [];
      tx.meta!.innerInstructions = [];
    }
    if (variant === "input") bytes.writeBigUInt64LE(177467301761n, 8);
    if (variant === "slippage") bytes.writeUInt16LE(10001, 24);
    if (variant === "minOut") {
      bytes.writeBigUInt64LE(13042571754n, 16);
      bytes.writeUInt16LE(0, 24);
    }
    if (variant === "owner")
      for (const b of tx.meta!.postTokenBalances!)
        if (b.owner === todayOwner) b.owner = "other";
    if (variant === "mint") route.accounts![4] = route.accounts![3];
    if (variant === "program") route.accounts![5] = JUPITER;
    if (variant === "optionalDest") route.accounts![7] = "other";
    if (variant === "self") route.accounts![9] = "other";
    if (variant === "sourceSlot")
      route.accounts![0] = tx.transaction.message.accountKeys![0].pubkey;
    if (variant === "missingLogs") tx.meta!.logMessages = [];
    if (variant === "caughtHop" || variant === "caughtRoute") {
      const program =
        variant === "caughtRoute"
          ? JUPITER
          : "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
      tx.meta!.logMessages = tx.meta!.logMessages!.map((l) =>
        l === `Program ${program} success`
          ? `Program ${program} failed: caught error`
          : l,
      );
    }
    if (variant === "wrongPoolMint")
      for (const b of [
        ...tx.meta!.preTokenBalances!,
        ...tx.meta!.postTokenBalances!,
      ])
        if (b.owner !== todayOwner) b.mint = "other";
    route.data = base58(bytes);
    expect(
      parseSolana(tx, todayOwner, signature).every(
        (e) => e.direction === "TRANSFER",
      ),
    ).toBe(true);
  });
});
