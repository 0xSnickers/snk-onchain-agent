import { AppError } from "../../common/http";
import type { DexscreenerProvider } from "./dexscreener.provider";
import { GeckoTerminalProvider, pickBestPool } from "./geckoterminal.provider";
import type { GmgnProvider } from "./gmgn.provider";
import { alignHistoricalWindow, MarketService } from "./market.service";

const ADDR = "0x5f2f4c96e39d49b4a8c32ef749825f9eda5d7777";

describe("GMGN-primary kline routing with non-corrupting GeckoTerminal fallback", () => {
  it("picks highest-liquidity pool and detects quote-side token placement", () => {
    const match = pickBestPool("bsc", ADDR, [
      {
        attributes: { address: "0xpool_small", reserve_in_usd: "500" },
        relationships: {
          base_token: { data: { id: `bsc_${ADDR}` } },
          quote_token: { data: { id: "bsc_0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c" } },
        },
      },
      {
        attributes: { address: "0xpool_big", reserve_in_usd: "34000" },
        relationships: {
          base_token: { data: { id: "bsc_0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c" } },
          quote_token: { data: { id: `bsc_${ADDR}` } },
        },
      },
    ]);
    expect(match).toEqual({ poolAddress: "0xpool_big", tokenParam: "quote" });
  });

  it("aligns historical cache windows without rounding upper bound past requested `to`", () => {
    expect(alignHistoricalWindow("1m", 1795800055, 1795800710)).toEqual({
      from: 1795800000,
      to: 1795800600,
    });
  });

  it("uses pure GMGN by default, falls back cleanly to pure GeckoTerminal on rate limit, and never mixes sources when pinned", async () => {
    const dex = {} as DexscreenerProvider;
    let rateLimited = false;
    const gmgn = {
      isRateLimited: jest.fn(() => rateLimited),
      kline: jest.fn().mockResolvedValue({
        source: "GMGN",
        chain: "bsc",
        address: ADDR,
        resolution: "1m",
        fetchedAt: "2026-11-28T07:00:00.000Z",
        candles: [{ time: 1795850000, open: 1, high: 2, low: 1, close: 2, volumeUsd: 100 }],
      }),
    } as unknown as GmgnProvider;

    const gecko = new GeckoTerminalProvider();
    const geckoSpy = jest.spyOn(gecko, "kline").mockResolvedValue({
      source: "GECKOTERMINAL",
      chain: "bsc",
      address: ADDR,
      resolution: "1m",
      fetchedAt: "2026-11-28T07:00:00.000Z",
      candles: [{ time: 1795850000, open: 1.01, high: 1.9, low: 1, close: 1.85, volumeUsd: 80 }],
    });

    const service = new MarketService(dex, gmgn, gecko);

    // 1. Default unpinned request goes straight to GMGN (GeckoTerminal is untouched)
    const res1 = (await service.kline("bsc", ADDR, "1m")) as { source: string };
    expect(res1.source).toBe("GMGN");
    expect(gmgn.kline).toHaveBeenCalledTimes(1);
    expect(geckoSpy).not.toHaveBeenCalled();

    // 2. When GMGN hits 429 on a fresh token/resolution with no GMGN cache, fall back cleanly to pure GeckoTerminal
    (gmgn.kline as jest.Mock).mockRejectedValueOnce(
      new AppError("GMGN_RATE_LIMITED", "GMGN rate limited; retry in 30s", 429),
    );
    const res2 = (await service.kline("bsc", ADDR, "5m")) as { source: string };
    expect(res2.source).toBe("GECKOTERMINAL");
    expect(geckoSpy).toHaveBeenCalledTimes(1);

    // 3. Pinned GMGN backfill/poll during rate limit NEVER injects GeckoTerminal bars
    rateLimited = true;
    (gmgn.kline as jest.Mock).mockRejectedValueOnce(
      new AppError("GMGN_RATE_LIMITED", "GMGN rate limited; retry in 30s", 429),
    );
    await expect(
      service.kline("bsc", ADDR, "15m", "1795800000", "1795840000", "GMGN"),
    ).rejects.toThrow("GMGN rate limited");
    expect(geckoSpy).toHaveBeenCalledTimes(1);

    // 4. Pinned GeckoTerminal backfill stays purely on GeckoTerminal
    const res4 = (await service.kline(
      "bsc",
      ADDR,
      "5m",
      "1795800000",
      "1795840000",
      "GECKOTERMINAL",
    )) as { source: string };
    expect(res4.source).toBe("GECKOTERMINAL");
    expect(geckoSpy).toHaveBeenCalledTimes(2);
  });
});
