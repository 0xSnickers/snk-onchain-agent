import { GmgnProvider } from "../src/modules/market/gmgn.provider";
import {
  isAllowedAvatarProxyUrl,
  MarketKlineMarksService,
} from "../src/modules/market/market-kline-marks.service";
import type { PrismaService } from "../src/prisma/prisma.service";

describe("MarketKlineMarksService", () => {
  it("merges tracked Wallet Tracker KOL trades with GMGN migration M mark", async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        id: "evt-buy-1",
        blockTime: new Date("2026-11-28T05:06:00.000Z"),
        direction: "BUY",
        txHash: "0xabc123",
        amountUi: "100000",
        tradeAmountUi: "100000",
        valueUsd: "42.5",
        quoteAmountUi: "0.075",
        quoteTokenSymbol: "BNB",
        wallet: {
          id: "w-1",
          address: "0xEf395D6A8eF0Fa4F2593eE3E10B9fd4df1fa5555",
          label: "TOM 🦋",
          avatarUrl: "https://unavatar.io/x/okmetom",
          twitterUsername: "okmetom",
        },
      },
    ]);
    const tokenMigration = jest.fn().mockResolvedValue({
      migratedAt: 1795841063,
      migratedPool: "0x816972819382ebcdd069dbae1c95cff57e9968e0",
      launchpadPlatform: "flap",
      migrationMarketCapUsd: 1287.37,
      overview: {
        symbol: "米",
        name: "Ricecoin",
        imageUrl: "https://gmgn.ai/external-res/rice.webp",
        platform: "flap",
        priceUsd: "0.00000643",
        change1hPercent: -65.8,
        volume1hUsd: 72812,
        liquidityUsd: 6991,
        marketCapUsd: 6430,
        holders: 124,
        url: "https://gmgn.ai/bsc/token/0xf348c599c74966c793aacd77840c5d3035057777",
      },
    });

    const service = new MarketKlineMarksService(
      { watchedWalletEvent: { findMany } } as unknown as PrismaService,
      { tokenMigration } as unknown as GmgnProvider,
    );

    const res = await service.getMarks(
      "bsc",
      "0xf348c599c74966c793aacd77840c5d3035057777",
    );

    expect(res.marks).toHaveLength(2);
    expect(res.marks.find((m) => m.kind === "KOL_BUY")).toMatchObject({
      id: "evt-buy-1",
      source: "WATCH_LEDGER",
      wallet: expect.objectContaining({
        label: "TOM 🦋",
        avatarUrl: "https://unavatar.io/x/okmetom",
      }),
    });
    expect(res.marks.find((m) => m.kind === "MIGRATED")).toMatchObject({
      time: 1795841063,
      source: "GMGN_TOKEN_INFO",
      launchpadPlatform: "flap",
    });
    expect(res.tokenOverview).toMatchObject({
      symbol: "米",
      holders: 124,
      marketCapUsd: 6430,
    });

    // Second call uses cached migration lookup without hitting GMGN CLI again
    await service.getMarks("bsc", "0xf348c599c74966c793aacd77840c5d3035057777");
    expect(tokenMigration).toHaveBeenCalledTimes(1);
  });

  it("enforces strict HTTPS allowlist for avatar proxy to block SSRF", () => {
    expect(isAllowedAvatarProxyUrl("https://unavatar.io/x/CookerFlips")).not.toBeNull();
    expect(isAllowedAvatarProxyUrl("https://pbs.twimg.com/profile_images/1.jpg")).not.toBeNull();
    expect(isAllowedAvatarProxyUrl("http://unavatar.io/x/CookerFlips")).toBeNull();
    expect(isAllowedAvatarProxyUrl("https://127.0.0.1/secret.png")).toBeNull();
    expect(isAllowedAvatarProxyUrl("https://evil.example.com/a.png")).toBeNull();
    expect(isAllowedAvatarProxyUrl("https://gmgn.ai/defi/images/a.png")).toBeNull();
  });
});
