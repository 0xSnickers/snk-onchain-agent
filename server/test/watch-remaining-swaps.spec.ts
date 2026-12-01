import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Prisma } from "@prisma/client";
import type { SolanaTransaction } from "../src/modules/watch/watch-solana-types";
import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import { base58 } from "./watch-swap.fixture";
import { pumpfunData } from "../src/modules/watch/watch-pumpfun-swap";
import { quotePrice } from "../src/modules/watch/watch-trade-details";
import { upgradeWatchSwaps } from "../src/modules/watch/watch-swap-upgrade";
import { enrichWatchEvents } from "../src/modules/watch/watch-event-enrichment";

const owner = "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6";
const kuro = "8LbBWesEQ5myfamxhxHtZ295RbvDigqSj2iCYex5pump";
const togi = "81TW4gTEH4aNsSaKCoBhoznx9AG8AiYoBXfvEzJkpump";
const duh = "6u1NqAcnH7pdHbYUygBSsVr6oAMShqagmWT1ZDYppump";
function fixture(prefix: string) {
  return JSON.parse(
    readFileSync(
      join(__dirname, "fixtures", `watch-remaining-${prefix}.json`),
      "utf8",
    ),
  ) as { signature: string; tx: SolanaTransaction };
}
function parse(prefix: string) {
  const { tx, signature } = fixture(prefix);
  return parseSolana(tx, owner, signature);
}
describe("remaining 2026-11-27 swaps from public finalized RPC fixtures", () => {
  it.each([
    ["2KSDKxs4", "BUY", "21232916.701502", "15.000000000", "pumpswap:3:2"],
    ["3CvgAU8Q", "SELL", "15924687.526126", "20.658926232", "pumpswap:3:0"],
    ["3uo6VH36", "SELL", "5308229.175376", "8.042000802", "pumpswap:3:0"],
  ])(
    "proves TOGI %s quantity and exact wallet quote excluding tips",
    (prefix, direction, amount, quote, tradeId) => {
      const events = parse(prefix);
      expect(events.find((e) => e.tokenAddress === togi)).toMatchObject({
        direction,
        tradeId,
        tradeAmountUi: amount,
        quoteTokenAddress: "native",
        quoteTokenSymbol: "SOL",
        quoteAmountUi: quote,
        valueUsd: null,
      });
      expect(
        events
          .filter((e) => e.logIndex === "native:4")
          .every((e) => e.direction === "TRANSFER"),
      ).toBe(true);
    },
  );
  it("proves Duh sell from authenticated event, base CPI, curve/fee conservation and wrap; RPC blockTime is not Clock", () => {
    const { tx, signature } = fixture("YGQXv6St");
    const events = parseSolana(tx, owner, signature);
    expect(events.find((e) => e.tokenAddress === duh)).toMatchObject({
      direction: "SELL",
      tradeId: "pump:1:4",
      tradeAmountUi: "29728174.736269",
      quoteTokenSymbol: "SOL",
      quoteAmountUi: "5.308382983",
      valueUsd: null,
    });
    expect(
      events
        .filter((e) =>
          ["native:1:7", "native:1:10", "native:2"].includes(e.logIndex),
        )
        .every((e) => e.direction === "TRANSFER"),
    ).toBe(true);
    tx.meta!.postBalances![3]++;
    expect(
      parseSolana(tx, owner, signature).every(
        (e) => e.direction === "TRANSFER",
      ),
    ).toBe(true);
  });
  it.each([
    ["4jSfDWrn", "BUY", "30.000000000", "route:3"],
    ["23CtykFH", "SELL", "2.619744004", "route:1"],
  ])(
    "composes Jupiter/Pump %s through zero-net SPCX into honest Kuro/SOL endpoints",
    (prefix, direction, quote, tradeId) => {
      const events = parse(prefix),
        trade = events.find((e) => e.tokenAddress === kuro)!;
      expect(trade).toMatchObject({
        direction,
        source: "SOLANA_RPC_DEX_SWAP",
        tradeId,
        tradeAmountUi: "16927348.785583",
        quoteTokenAddress: "native",
        quoteTokenSymbol: "SOL",
        quoteAmountUi: quote,
        valueUsd: null,
      });
      expect(trade.priceQuote).toBe(
        quotePrice(
          16927348785583n,
          6,
          prefix === "4jSfDWrn" ? 30000000000n : 2619744004n,
          9,
        ),
      );
      if (direction === "BUY")
        expect(events.find((e) => e.logIndex === "native:3:0")).toMatchObject({
          direction: "SELL",
          tradeId,
          tradeAmountUi: "30.000000000",
          quoteTokenAddress: kuro,
          quoteAmountUi: "16927348.785583",
        });
      else
        expect(
          events
            .filter((e) => e.tokenAddress !== kuro)
            .every((e) => e.direction === "TRANSFER"),
        ).toBe(true);
    },
  );
  it.each([
    "amount",
    "mint",
    "account",
    "unknownPump",
    "unknownJupiter",
    "caughtHop",
    "missingLogs",
    "missingHopLog",
    "missingDecimals",
    "sideTransfer",
  ])("fails closed for a broken composition: %s", (variant) => {
    const { tx, signature } = fixture("4jSfDWrn"),
      inner = tx.meta!.innerInstructions!.find(
        (g) => g.index === 3,
      )!.instructions;
    const pump = inner[14],
      jup = inner[2];
    if (variant === "amount") {
      inner[17].parsed!.info!.tokenAmount!.amount = "4086";
      const bytes = pumpfunData(pump.data)!;
      bytes.writeBigUInt64LE(16428970n, 8);
      pump.data = base58(bytes);
    }
    if (variant === "mint") pump.accounts![4] = kuro;
    if (variant === "account") pump.accounts![6] = pump.accounts![5];
    if (variant === "unknownPump") pump.data = base58(Buffer.alloc(24));
    if (variant === "unknownJupiter") jup.data = base58(Buffer.alloc(54));
    if (variant === "caughtHop")
      tx.meta!.logMessages = tx.meta!.logMessages!.map((l) =>
        l === `Program ${pump.programId} success`
          ? `Program ${pump.programId} failed: caught`
          : l,
      );
    if (variant === "missingLogs") tx.meta!.logMessages = [];
    if (variant === "missingHopLog") {
      const index = tx.meta!.logMessages!.findIndex(
        (l) => l === `Program ${inner[15].programId} invoke [3]`,
      );
      tx.meta!.logMessages!.splice(index, 2);
    }
    if (variant === "missingDecimals") {
      tx.meta!.preTokenBalances = tx.meta!.preTokenBalances!.filter(
        (b) => b.mint !== kuro,
      );
      tx.meta!.postTokenBalances = tx.meta!.postTokenBalances!.filter(
        (b) => b.mint !== kuro,
      );
      pump.data = base58(Buffer.alloc(24));
    }
    if (variant === "sideTransfer") inner[13].parsed!.type = "transfer";
    expect(
      parseSolana(tx, owner, signature).every(
        (e) => e.direction === "TRANSFER" && !e.tradeId && !e.quoteAmountUi,
      ),
    ).toBe(true);
  });
  it.each(["5yAEzVSb", "3z1bx8uQ", "hM4AuEUw"])(
    "keeps plain transfer/claim %s out of TRADE",
    (prefix) => {
      expect(
        parse(prefix).every((e) => e.direction === "TRANSFER" && !e.tradeId),
      ).toBe(true);
    },
  );
  it("reconciles a composed quote with same-direction guarded writes and enrichment, never flips a cached trade", async () => {
    const events = parse("4jSfDWrn"),
      updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      watchedWalletEvent: { updateMany },
    } as unknown as Prisma.TransactionClient;
    await upgradeWatchSwaps(tx, "wallet", "solana", events);
    const corrections = updateMany.mock.calls
      .map(([c]) => c)
      .filter((c) => c.where.source);
    expect(corrections).toHaveLength(2);
    for (const { where, data } of corrections) {
      expect(where).toMatchObject({
        walletId: "wallet",
        chain: "solana",
        amountRaw: expect.any(String),
        direction: expect.stringMatching(/BUY|SELL/),
        source: {
          in: ["SOLANA_RPC_PUMPSWAP_SWAP", "SOLANA_RPC_JUPITER_ROUTE_SWAP"],
        },
      });
      expect(data).toEqual({ source: "SOLANA_RPC_DEX_SWAP" });
    }
    updateMany.mockClear();
    await enrichWatchEvents(tx, "wallet", "solana", events);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          direction: "SELL",
          source: "SOLANA_RPC_DEX_SWAP",
        }),
        data: expect.objectContaining({
          tradeId: "route:3",
          quoteTokenAddress: kuro,
          quoteAmountUi: "16927348.785583",
        }),
      }),
    );
  });
});
