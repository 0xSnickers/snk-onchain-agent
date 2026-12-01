import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import {
  PUMP_BONDING,
  pumpfunData,
} from "../src/modules/watch/watch-pumpfun-swap";
import { base58, owner } from "./watch-swap.fixture";
import { bondingFixture, refreshBondingLogs } from "./watch-pumpfun.fixture";
import { todayFixture, todayOwner, todayMint } from "./watch-today.fixture";
import type { SolanaTransaction } from "../src/modules/watch/watch-solana-types";
const parse = (tx: SolanaTransaction) => parseSolana(tx, todayOwner, "fixture");
const pump = (tx: SolanaTransaction) =>
  tx.meta!.innerInstructions![0].instructions.find(
    (i) =>
      i.programId === PUMP_BONDING && (pumpfunData(i.data)?.length ?? 0) <= 25,
  )!;
const noTrades = (tx: SolanaTransaction) =>
  expect(parse(tx).every((e) => e.direction === "TRANSFER")).toBe(true);

describe("Pump native quote proof and real partial-fill buy", () => {
  it("supports exactQuote partial_fill with SPL legs while fixed-base partial still rejects", () => {
    for (const variant of ["buy_exact_quote_in_v3", "buy_v3"] as const) {
      const tx = bondingFixture(variant),
        i = tx.transaction.message.instructions[0];
      const bytes = pumpfunData(i.data)!;
      bytes[24] = 1;
      i.data = base58(bytes);
      expect(parseSolana(tx, owner, "fixture").map((e) => e.direction)).toEqual(
        variant.includes("exact") ? ["BUY", "SELL"] : ["TRANSFER", "TRANSFER"],
      );
    }
  });
  it("upgrades actual Token-2022 buy and only native:1:14, preserving observed quantities", () => {
    const { tx } = todayFixture("buy");
    expect(pumpfunData(pump(tx).data)![24]).toBe(1);
    expect(pump(tx).accounts![7]).toBe(pump(tx).accounts![10]);
    const trades = parse(tx).filter((e) => e.direction !== "TRANSFER");
    expect(trades.map((e) => [e.logIndex, e.amountRaw, e.direction])).toEqual([
      [`token:${todayMint}`, "22083966214317", "BUY"],
      ["native:1:14", "-4950000000", "SELL"],
    ]);
    expect(
      trades.every((e) => e.source === "SOLANA_RPC_PUMPFUN_BONDING_SWAP"),
    ).toBe(true);
    const event = tx.meta!.innerInstructions![0].instructions.find(
      (i) => (i.data?.length ?? 0) > 256,
    )!;
    expect(pumpfunData(event.data)).toBeNull();
  });
  it.each([
    "budget",
    "minimum",
    "partialInvalid",
    "missingQuote",
    "siblingQuote",
    "otherDestination",
    "baseOwner",
    "baseAlias",
    "unsigned",
    "failed",
    "eventOnly",
  ])("rejects native evidence: %s", (variant) => {
    const { tx } = todayFixture("buy"),
      i = pump(tx),
      bytes = pumpfunData(i.data)!;
    const group = tx.meta!.innerInstructions![0].instructions,
      quote = group[14];
    if (variant === "budget") bytes.writeBigUInt64LE(4949999999n, 8);
    if (variant === "minimum") bytes.writeBigUInt64LE(22083966214318n, 16);
    if (variant === "partialInvalid") bytes[24] = 2;
    if (variant === "missingQuote") group.splice(14, 1);
    if (variant === "siblingQuote") quote.stackHeight = 2;
    if (variant === "otherDestination")
      quote.parsed!.info!.destination = "unrelated";
    if (variant === "baseOwner")
      tx.meta!.postTokenBalances!.find((b) => b.owner === todayOwner)!.owner =
        "other";
    if (variant === "baseAlias") i.accounts![9] = i.accounts![6];
    if (variant === "unsigned")
      tx.transaction.message.accountKeys![0].signer = false;
    if (variant === "failed") tx.meta!.err = { InstructionError: [1, 1] };
    if (variant === "eventOnly")
      Buffer.from("e445a52e51cb9a1d", "hex").copy(bytes);
    i.data = base58(bytes);
    refreshBondingLogs(tx);
    noTrades(tx);
  });
  it("proves the nested SellV3 with authenticated self-CPI and exact net proceeds", () => {
    const { tx } = todayFixture("sell");
    const events = parse(tx);
    expect(events.find((e) => e.tokenAddress === todayMint)).toMatchObject({
      direction: "SELL",
      amountRaw: "-22083966214317",
      quoteTokenAddress: "native",
      quoteAmountUi: "5.264753399",
    });
    expect(events.find((e) => e.logIndex === "native:pump:1:4")).toMatchObject({
      direction: "BUY",
      amountRaw: "5264753399",
      tradeId: "pump:1:4",
    });
    expect(events.filter((e) => e.direction !== "TRANSFER")).toHaveLength(2);
  });
  function isolatedSell() {
    const { tx } = todayFixture("sell"),
      swap = pump(tx),
      group = tx.meta!.innerInstructions![0].instructions;
    tx.transaction.message.instructions = [swap];
    tx.meta!.innerInstructions = [
      {
        index: 0,
        instructions: group.slice(5, 7).map((i) => ({ ...i, stackHeight: 2 })),
      },
    ];
    refreshBondingLogs(tx);
    return tx;
  }
  it("proves isolated native sell debit without using owner balances, fees, or events", () => {
    const tx = isolatedSell();
    expect(parse(tx).map((e) => [e.amountRaw, e.direction])).toEqual([
      ["-22083966214317", "SELL"],
    ]);
    const ownerIndex = tx.transaction.message.accountKeys!.findIndex(
      (k) => k.pubkey === todayOwner,
    );
    tx.meta!.preBalances![ownerIndex] = 0;
    tx.meta!.postBalances![ownerIndex] = 0;
    expect(parse(tx)[0].direction).toBe("SELL");
  });
  it.each([
    "missingBalances",
    "unsafeBalance",
    "noDebit",
    "minimum",
    "otherCurveWriter",
    "baseOwner",
  ])("rejects ambiguous or insufficient sell debit: %s", (variant) => {
    const tx = isolatedSell(),
      swap = tx.transaction.message.instructions[0];
    const index = tx.transaction.message.accountKeys!.findIndex(
      (k) => k.pubkey === swap.accounts![5],
    );
    if (variant === "missingBalances") delete tx.meta!.preBalances;
    if (variant === "unsafeBalance")
      tx.meta!.preBalances![index] = Number.MAX_SAFE_INTEGER + 1;
    if (variant === "noDebit")
      tx.meta!.postBalances![index] = tx.meta!.preBalances![index];
    if (variant === "minimum") {
      const b = pumpfunData(swap.data)!;
      b.writeBigUInt64LE(5290077530n, 16);
      swap.data = base58(b);
    }
    if (variant === "baseOwner")
      tx.meta!.preTokenBalances!.find((b) => b.owner === todayOwner)!.owner =
        "other";
    if (variant === "otherCurveWriter")
      tx.transaction.message.instructions.push({
        programId: "11111111111111111111111111111111",
        parsed: {
          type: "transfer",
          info: {
            source: "unrelated",
            destination: swap.accounts![5],
            lamports: 1,
          },
        },
      });
    refreshBondingLogs(tx);
    noTrades(tx);
  });
});
