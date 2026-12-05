import { AppError } from "../src/common/http";
import { DexscreenerProvider } from "../src/modules/market/dexscreener.provider";
import { GmgnProvider } from "../src/modules/market/gmgn.provider";
import { MarketService } from "../src/modules/market/market.service";
import { NetworkService } from "../src/common/network.service";
describe("MarketService", () => {
  const original = global.fetch;
  afterEach(() => {
    global.fetch = original;
  });
  it("filters by network, preserves null data, sorts liquidity and caches", async () => {
    const pair = (chainId: string, liquidity: number) => ({
      chainId,
      pairAddress: String(liquidity),
      dexId: "dex",
      baseToken: { name: "Test", symbol: "T", address: "0xabc" },
      quoteToken: { symbol: "USD" },
      liquidity: { usd: liquidity },
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        pairs: [pair("base", 10000), pair("bsc", 1), pair("bsc", 200)],
      }),
    });
    const service = new DexscreenerProvider({
      json: async (...args: unknown[]) =>
        (await global.fetch(args[0] as string)).json(),
    } as unknown as NetworkService);
    const result = (await service.search("BNB", "bsc")) as {
      pairs: { liquidityUsd: number; priceUsd: string | null }[];
    };
    expect(result.pairs.map((p) => p.liquidityUsd)).toEqual([200, 1]);
    expect(result.pairs[0].priceUsd).toBeNull();
    await service.search("BNB", "bsc");
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
  it("reports upstream errors rather than returning fabricated rows", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("network"));
    await expect(
      new DexscreenerProvider({
        json: async (...args: unknown[]) =>
          (await global.fetch(args[0] as string)).json(),
      } as unknown as NetworkService).search("BNB", "bsc"),
    ).rejects.toMatchObject({ code: "MARKET_UNAVAILABLE" });
  });

  it("validates kline from/to range and forwards 30s resolution and time window to GmgnProvider", async () => {
    const klineMock = jest.fn().mockResolvedValue({
      source: "GMGN",
      chain: "bsc",
      address: "0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777",
      resolution: "30s",
      fetchedAt: "2026-11-28T04:00:00.000Z",
      candles: [],
    });
    const service = new MarketService(
      {} as DexscreenerProvider,
      { kline: klineMock } as unknown as GmgnProvider,
    );

    await expect(
      service.kline(
        "bsc",
        "0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777",
        "30s",
        "1795835000",
        "1795834000",
      ),
    ).rejects.toThrow("from timestamp must be earlier than to timestamp");

    await service.kline(
      "bsc",
      "0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777",
      "30s",
      "1795830000",
      "1795833600",
    );
    expect(klineMock).toHaveBeenCalledWith(
      "bsc",
      "0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777",
      "30s",
      { from: 1795830000, to: 1795833600 },
    );
  });

  it("retries transient UPSTREAM_UNAVAILABLE once and shares top boosts across chains", async () => {
    const jsonMock = jest
      .fn()
      .mockRejectedValueOnce(
        new AppError("UPSTREAM_UNAVAILABLE", "Upstream request failed or timed out"),
      )
      .mockResolvedValueOnce([
        { chainId: "solana", tokenAddress: "So11111111111111111111111111111111111111112" },
        { chainId: "solana", tokenAddress: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
      ])
      .mockResolvedValueOnce([
        {
          chainId: "solana",
          dexId: "raydium",
          pairAddress: "pair-1",
          url: "https://dexscreener.com/solana/pair-1",
          baseToken: {
            symbol: "WSOL",
            name: "Wrapped SOL",
            address: "So11111111111111111111111111111111111111112",
          },
          quoteToken: { symbol: "USDC" },
          priceUsd: "150.5",
          liquidity: { usd: 500_000 },
          volume: { h1: 80_000, h24: 900_000 },
          priceChange: { h1: 3.2 },
        },
      ]);

    const provider = new DexscreenerProvider({
      json: jsonMock,
    } as unknown as NetworkService);

    const bscFeed = await provider.topBoostedScanFeed("bsc");
    expect(bscFeed.items).toEqual([]);
    const solFeed = await provider.topBoostedScanFeed("solana");
    expect(solFeed.items).toHaveLength(1);
    expect(solFeed.items[0]?.symbol).toBe("WSOL");

    // 2 calls for boosts (1 transient fail + 1 retry) + 1 call for solana tokens (raw comma)
    expect(jsonMock).toHaveBeenCalledTimes(3);
    expect(jsonMock.mock.calls[2][0]).toBe(
      "https://api.dexscreener.com/tokens/v1/solana/So11111111111111111111111111111111111111112,EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    );
  });

  it("propagates UPSTREAM_UNAVAILABLE honestly when boosts retries exhaust", async () => {
    const jsonMock = jest
      .fn()
      .mockRejectedValue(
        new AppError("UPSTREAM_UNAVAILABLE", "Upstream request failed or timed out"),
      );
    const provider = new DexscreenerProvider({
      json: jsonMock,
    } as unknown as NetworkService);

    await expect(provider.topBoostedScanFeed("bsc")).rejects.toMatchObject({
      code: "UPSTREAM_UNAVAILABLE",
    });
    expect(jsonMock).toHaveBeenCalledTimes(2);
  });
});
