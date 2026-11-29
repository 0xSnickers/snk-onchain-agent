import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import { pumpfunData } from "../src/modules/watch/watch-pumpfun-swap";
import { decodeBase58 } from "../src/modules/market/token-address";
import { base58 } from "./watch-swap.fixture";
import { todayFixture, todayMint, todayOwner } from "./watch-today.fixture";
import { refreshBondingLogs, dividendFixture } from "./watch-pumpfun.fixture";
import { quotePrice } from "../src/modules/watch/watch-trade-details";

describe("proven trade quantities and native SellV3 event corroboration", () => {
  it("keeps Jupiter wallet net distinct from actual route amount and historical quote", () => {
    const { tx, signature } = todayFixture("jupiter");
    const events = parseSolana(tx, todayOwner, signature);
    expect(events[0]).toMatchObject({
      amountRaw: "251810878",
      amountUi: "251.810878",
      tradeAmountUi: "13042.571753",
      quoteAmountUi: "177.467301762",
      quoteTokenAddress: "native",
    });
    expect(events[1]).toMatchObject({
      tradeAmountUi: "177.467301762",
      quoteTokenSymbol: "USDC",
      quoteAmountUi: "13042.571753",
      valueUsd: null,
    });
    expect(events[0].tradeId).toBe(events[1].tradeId);
  });
  it("prices the Pump buy from the direct 4.95 SOL curve payment only", () => {
    const { tx } = todayFixture("buy");
    const trades = parseSolana(tx, todayOwner, "fixture").filter(
      (e) => e.direction !== "TRANSFER",
    );
    expect(trades).toHaveLength(2);
    expect(trades[0]).toMatchObject({
      tradeAmountUi: "22083966.214317",
      quoteAmountUi: "4.950000000",
      quoteTokenSymbol: "SOL",
      valueUsd: null,
    });
    expect(trades[1].tradeId).toBe(trades[0].tradeId);
    expect(trades[0].priceQuote).toBe(
      quotePrice(22083966214317n, 6, 4950000000n, 9),
    );
  });
  it.each([
    "eventTag",
    "eventAuthority",
    "eventProgram",
    "eventMint",
    "eventUser",
    "eventBase",
    "eventBuy",
    "eventTime",
    "eventFee",
    "eventQuote",
    "eventMode",
    "shareholders",
    "truncated",
    "noEvent",
    "siblingEvent",
    "caughtEvent",
    "curveDebit",
    "feeCredit",
    "wrongWrap",
    "wrongWrapMint",
    "noClose",
    "baseAmount",
  ])("fails closed for %s", (variant) => {
    const { tx } = todayFixture("sell"),
      group = tx.meta!.innerInstructions![0].instructions;
    const swap = group[4],
      event = group[6],
      bytes = decodeBase58(event.data!);
    if (variant === "eventTag") bytes[8] ^= 1;
    if (variant === "eventAuthority") event.accounts![0] = todayOwner;
    if (variant === "eventProgram")
      event.programId = tx.transaction.message.instructions[0].programId;
    if (variant === "eventMint") bytes[16] ^= 1;
    if (variant === "eventUser") bytes[65] ^= 1;
    if (variant === "eventBase") bytes.writeBigUInt64LE(1n, 56);
    if (variant === "eventBuy") bytes[64] = 1;
    if (variant === "eventTime") bytes.writeBigInt64LE(0n, 97);
    if (variant === "eventFee") bytes.writeBigUInt64LE(1n, 177);
    if (variant === "eventQuote") bytes.writeBigUInt64LE(1n, 343);
    if (variant === "eventMode") bytes[274] = 1;
    if (variant === "shareholders") bytes.writeUInt32LE(1, 307);
    if (variant === "siblingEvent") event.stackHeight = 2;
    if (variant === "curveDebit") tx.meta!.postBalances![3]++;
    if (variant === "feeCredit") tx.meta!.postBalances![5]++;
    if (variant === "wrongWrap") group[7].parsed!.info!.lamports!++;
    if (variant === "wrongWrapMint") group[3].parsed!.info!.mint = todayMint;
    if (variant === "noClose") group.splice(9, 1);
    if (variant === "baseAmount") {
      const b = pumpfunData(swap.data)!;
      b.writeBigUInt64LE(1n, 8);
      swap.data = base58(b);
    }
    event.data = base58(
      variant === "truncated" ? bytes.subarray(0, 100) : bytes,
    );
    if (variant === "noEvent") group.splice(6, 1);
    refreshBondingLogs(tx);
    if (variant === "caughtEvent") {
      const index = tx.meta!.logMessages!.findIndex(
        (l) => l === `Program ${event.programId} invoke [3]`,
      );
      tx.meta!.logMessages![index + 1] =
        `Program ${event.programId} failed: caught`;
    }
    const parsed = parseSolana(tx, todayOwner, "fixture");
    expect(
      parsed.every(
        (e) => e.direction === "TRANSFER" && !e.tradeId && !e.priceQuote,
      ),
    ).toBe(true);
  });
  it("leaves distributions and fractional prices honest", () => {
    expect(
      parseSolana(dividendFixture(), "holder-0", "fixture").every(
        (e) => !e.tradeId,
      ),
    ).toBe(true);
    expect(quotePrice(3n, 0, 1n, 0)).toBe("0." + "3".repeat(36));
  });
});
