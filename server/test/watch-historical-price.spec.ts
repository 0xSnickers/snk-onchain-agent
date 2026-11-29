import { AppError } from "../src/common/http";
import type { NetworkService } from "../src/common/network.service";
import type { CollectedEvent } from "../src/modules/watch/watch-adapter";
import {
  WatchHistoricalPriceProvider,
  multiplyDecimals,
} from "../src/modules/watch/watch-historical-price.provider";

function swapEvent(overrides: Partial<CollectedEvent> = {}): CollectedEvent {
  return {
    txHash: "sig-1",
    logIndex: "token:mintA",
    blockTime: new Date("2026-11-27T03:06:49.000Z"),
    direction: "BUY",
    tokenAddress: "mintA",
    tokenSymbol: "SOLCAP",
    tokenName: "SOLCAP",
    imageUrl: null,
    amountRaw: "13486139487086",
    amountUi: "13486139.487086",
    tradeId: "pump:1:12",
    tradeAmountUi: "13486139.487086",
    quoteTokenAddress: "native",
    quoteTokenSymbol: "SOL",
    quoteAmountUi: "4.950000000",
    priceQuote: "0.0000003670435",
    valueUsd: null,
    counterparty: null,
    source: "SOLANA_RPC_PUMPFUN_BONDING_SWAP",
    ...overrides,
  };
}

describe("WatchHistoricalPriceProvider", () => {
  it("multiplies exact unsigned decimals without floating-point drift", () => {
    expect(multiplyDecimals("4.950000000", "71.957576", 6)).toBe("356.190001");
    expect(multiplyDecimals("0", "72.00")).toBeNull();
    expect(multiplyDecimals("-1", "72.00")).toBeNull();
  });

  it("enriches verified swaps using exact 1m historical klines, caches by minute, and skips transfers", async () => {
    const json = jest.fn().mockResolvedValue([
      [1795748760000, "71.90", "72.10", "71.80", "71.957576", "100"],
    ]);
    const provider = new WatchHistoricalPriceProvider({
      json,
    } as unknown as NetworkService);

    const buy = swapEvent();
    const sellCounter = swapEvent({
      logIndex: "native:1:14",
      direction: "SELL",
      tokenAddress: "native",
      tokenSymbol: "SOL",
      tradeAmountUi: "4.950000000",
      quoteTokenAddress: "mintA",
      quoteTokenSymbol: "SOLCAP",
      quoteAmountUi: "13486139.487086",
    });
    const transfer = swapEvent({
      direction: "TRANSFER",
      source: "SOLANA_RPC_SYSTEM_TRANSFER",
    });

    await provider.enrich("solana", [buy, sellCounter, transfer]);
    expect(json).toHaveBeenCalledTimes(1);
    expect(json.mock.calls[0][0]).toContain("symbol=SOLUSDT&interval=1m");
    expect(buy.valueUsd).toBe("356.190001");
    expect(sellCounter.valueUsd).toBe("356.190001");
    expect(transfer.valueUsd).toBeNull();

    // Cached minute is reused without another upstream call.
    const another = swapEvent({ txHash: "sig-2" });
    await provider.enrich("solana", [another]);
    expect(json).toHaveBeenCalledTimes(1);
    expect(another.valueUsd).toBe("356.190001");
  });

  it("leaves valueUsd null and stops current batch on rate limit without throwing", async () => {
    const json = jest
      .fn()
      .mockRejectedValueOnce(new AppError("UPSTREAM_RATE_LIMITED", "429", 429));
    const provider = new WatchHistoricalPriceProvider({
      json,
    } as unknown as NetworkService);
    const e1 = swapEvent({ blockTime: new Date("2026-11-27T04:00:10.000Z") });
    const e2 = swapEvent({ blockTime: new Date("2026-11-27T05:00:10.000Z") });

    await provider.enrich("solana", [e1, e2]);
    expect(json).toHaveBeenCalledTimes(1);
    expect(e1.valueUsd).toBeNull();
    expect(e2.valueUsd).toBeNull();
  });
});
