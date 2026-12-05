import { ScannerFeedProvider } from "./scanner-feed.provider";
import { ScannerRepository } from "./scanner.repository";
import { ScannerService } from "./scanner.service";

describe("ScannerService retention pruning and board telemetry", () => {
  function makeDeps() {
    const feed = {
      collect: jest.fn(),
    } as unknown as ScannerFeedProvider;
    const repo = {
      getRecentSmartWalletFlows: jest.fn(),
      getRecentSnapshotsByTokens: jest.fn(),
      getExistingSignalsByTokens: jest.fn(),
      saveSnapshots: jest.fn(),
      upsertSignals: jest.fn(),
      recordScanRun: jest.fn(),
      listSignals: jest.fn().mockResolvedValue([]),
      latestScanRun: jest.fn().mockResolvedValue({
        id: "run-1",
        chain: "bsc",
        marketRegime: "NORMAL",
        sourcesJson: [],
        startedAt: new Date("2026-12-02T12:00:00.000Z"),
        finishedAt: new Date("2026-12-02T12:00:03.250Z"),
      }),
      findSignalById: jest.fn(),
      listSignalSnapshots: jest.fn(),
      pruneOldSnapshots: jest.fn().mockResolvedValue(420),
      pruneOldScanRuns: jest.fn().mockResolvedValue(12),
    } as unknown as ScannerRepository;
    return { feed, repo };
  }

  it("prunes expired snapshots and scan runs at most once per 6-hour window", async () => {
    const { feed, repo } = makeDeps();
    const service = new ScannerService(feed, repo);
    const t0 = new Date("2026-12-02T12:00:00Z");

    const first = await service.maybePruneExpiredRecords(t0);
    expect(first).toEqual({ ran: true, deletedSnapshots: 420, deletedRuns: 12 });
    expect(repo.pruneOldSnapshots).toHaveBeenCalledTimes(1);
    expect(repo.pruneOldScanRuns).toHaveBeenCalledTimes(1);

    // 1 hour later -> throttled
    const second = await service.maybePruneExpiredRecords(
      new Date(t0.getTime() + 3_600_000),
    );
    expect(second.ran).toBe(false);
    expect(repo.pruneOldSnapshots).toHaveBeenCalledTimes(1);

    // 6 hours later -> runs again
    const third = await service.maybePruneExpiredRecords(
      new Date(t0.getTime() + 6 * 3_600_000),
    );
    expect(third.ran).toBe(true);
    expect(repo.pruneOldSnapshots).toHaveBeenCalledTimes(2);
  });

  it("isolates prune errors without throwing and reports scan duration & retention on board", async () => {
    const { feed, repo } = makeDeps();
    (repo.pruneOldSnapshots as jest.Mock).mockRejectedValueOnce(
      new Error("db busy"),
    );
    const service = new ScannerService(feed, repo);

    const pruneRes = await service.maybePruneExpiredRecords(
      new Date("2026-12-02T12:00:00Z"),
    );
    expect(pruneRes).toEqual({ ran: true, deletedSnapshots: 0, deletedRuns: 0 });

    const board = await service.getBoard("bsc");
    expect(board.lastScanDurationMs).toBe(3250);
    expect(board.snapshotRetentionDays).toBe(7);
  });

  it("follows up on off-feed live signals so dropped tokens still evaluate and invalidate", async () => {
    const { feed, repo } = makeDeps();
    const offFeedAddr = "0x9999999999999999999999999999999999999999";
    (feed.collect as jest.Mock).mockResolvedValue({
      samples: [],
      sources: [{ source: "GMGN_TRENDING", ok: true, count: 0, errorCode: null, message: null }],
    });
    (feed as unknown as Record<string, jest.Mock>).collectFollowUp = jest.fn().mockResolvedValue({
      samples: [
        {
          chain: "bsc",
          tokenAddress: offFeedAddr,
          tokenAddressNormalized: offFeedAddr,
          symbol: "ZOMB",
          name: "Zombie",
          imageUrl: null,
          platform: "pancakeswap",
          url: "https://dexscreener.com/bsc/pair",
          source: "DEXSCREENER_FOLLOWUP",
          priceUsd: 0.01,
          liquidityUsd: 50_000,
          marketCapUsd: 200_000,
          volume1hUsd: 20_000,
          volume24hUsd: 100_000,
          change1hPercent: -35,
          holders: null,
          buys1h: 10,
          sells1h: 40,
          smartWalletBuys: 0,
          smartWalletSells: 0,
          smartWalletNetUsd: 0,
          top10HolderPercent: null,
          isHoneypot: null,
          renounced: null,
          poolBurnedRatio: null,
          launchpadProgress: null,
          rankPosition: null,
          tokenCreatedAt: null,
          sampledAt: new Date("2026-12-02T12:00:00Z"),
        },
      ],
      source: { source: "DEXSCREENER_FOLLOWUP", ok: true, count: 1, errorCode: null, message: null },
    });
    (repo.getRecentSmartWalletFlows as jest.Mock).mockResolvedValue(new Map());
    (repo as unknown as Record<string, jest.Mock>).listFollowUpSignals = jest.fn().mockResolvedValue([
      {
        id: "sig-zomb",
        chain: "bsc",
        tokenAddress: offFeedAddr,
        tokenAddressNormalized: offFeedAddr,
        symbol: "ZOMB",
        name: "Zombie",
        imageUrl: null,
        platform: "pancakeswap",
        url: "https://gmgn.ai/bsc/token/" + offFeedAddr,
        state: "ACTIVE_SILVER",
        tier: "SILVER",
        triggeredTier: "SILVER",
        liquidityUsd: 80_000,
        triggeredAt: new Date("2026-12-02T11:00:00Z"),
        triggerPriceUsd: 0.02,
        peakPriceSinceTrigger: 0.022,
        troughPriceSinceTrigger: 0.018,
        invalidatedAt: null,
        invalidatedPriceUsd: null,
        postInvalidationLowUsd: null,
        invalidationReason: null,
        firstSeenAt: new Date("2026-12-02T10:30:00Z"),
        lastEvaluatedAt: new Date("2026-12-02T11:55:00Z"),
      },
    ]);
    (repo.getRecentSnapshotsByTokens as jest.Mock).mockResolvedValue(new Map());
    (repo.getExistingSignalsByTokens as jest.Mock).mockResolvedValue(
      new Map([
        [
          offFeedAddr,
          {
            id: "sig-zomb",
            chain: "bsc",
            tokenAddressNormalized: offFeedAddr,
            state: "ACTIVE_SILVER",
            tier: "SILVER",
            triggeredTier: "SILVER",
            liquidityUsd: 80_000,
            triggeredAt: new Date("2026-12-02T11:00:00Z"),
            triggerPriceUsd: 0.02,
            peakPriceSinceTrigger: 0.022,
            troughPriceSinceTrigger: 0.018,
            invalidatedAt: null,
            invalidatedPriceUsd: null,
            postInvalidationLowUsd: null,
            invalidationReason: null,
            firstSeenAt: new Date("2026-12-02T10:30:00Z"),
          },
        ],
      ]),
    );
    (repo.saveSnapshots as jest.Mock).mockResolvedValue(undefined);
    (repo.upsertSignals as jest.Mock).mockResolvedValue(new Map([[offFeedAddr, "sig-zomb"]]));
    (repo.recordScanRun as jest.Mock).mockResolvedValue({ id: "run-2" });

    const service = new ScannerService(feed, repo);
    const res = await service.triggerScan("bsc", "MANUAL");

    expect((feed as unknown as Record<string, jest.Mock>).collectFollowUp).toHaveBeenCalledTimes(1);
    expect(res.sources.some((s) => s.source === "DEXSCREENER_FOLLOWUP" && s.count === 1)).toBe(true);
    const upserted = (repo.upsertSignals as jest.Mock).mock.calls[0][0];
    expect(upserted[0].state).toBe("INVALIDATED");
    expect(upserted[0].invalidationReason).toBe("STRUCTURE_STOP_BROKEN");
    expect(upserted[0].triggeredTier).toBe("SILVER");
  });

  it("invalidates 4h+ stale live signals with FEED_PAIR_MISSING when follow-up succeeds without a pair", async () => {
    const { feed, repo } = makeDeps();
    const deadAddr = "0x8888888888888888888888888888888888888888";
    (feed.collect as jest.Mock).mockResolvedValue({
      samples: [],
      sources: [{ source: "GMGN_TRENDING", ok: true, count: 0, errorCode: null, message: null }],
    });
    (feed as unknown as Record<string, jest.Mock>).collectFollowUp = jest.fn().mockResolvedValue({
      samples: [],
      source: { source: "DEXSCREENER_FOLLOWUP", ok: true, count: 0, errorCode: null, message: null },
    });
    (repo.getRecentSmartWalletFlows as jest.Mock).mockResolvedValue(new Map());
    (repo as unknown as Record<string, jest.Mock>).listFollowUpSignals = jest.fn().mockResolvedValue([
      {
        id: "sig-dead",
        chain: "bsc",
        tokenAddress: deadAddr,
        tokenAddressNormalized: deadAddr,
        symbol: "DEAD",
        name: "Dead",
        imageUrl: null,
        platform: "pancakeswap",
        url: "https://gmgn.ai/bsc/token/" + deadAddr,
        state: "ACTIVE_SILVER",
        tier: "SILVER",
        triggeredTier: "SILVER",
        liquidityUsd: 40_000,
        triggeredAt: new Date(Date.now() - 6 * 3_600_000),
        triggerPriceUsd: 0.02,
        peakPriceSinceTrigger: 0.021,
        troughPriceSinceTrigger: 0.019,
        invalidatedAt: null,
        invalidatedPriceUsd: null,
        postInvalidationLowUsd: null,
        invalidationReason: null,
        firstSeenAt: new Date(Date.now() - 7 * 3_600_000),
        lastEvaluatedAt: new Date(Date.now() - 5 * 3_600_000),
      },
    ]);
    (repo as unknown as Record<string, jest.Mock>).invalidateStaleSignals = jest.fn().mockResolvedValue(1);
    (repo.recordScanRun as jest.Mock).mockResolvedValue({ id: "run-3" });

    const service = new ScannerService(feed, repo);
    await service.triggerScan("bsc", "MANUAL");

    expect((repo as unknown as Record<string, jest.Mock>).invalidateStaleSignals).toHaveBeenCalledWith(
      ["sig-dead"],
      expect.any(Date),
      "FEED_PAIR_MISSING",
    );
  });

  it("enforces 30s cooldown on repeated manual scans to protect upstream rate limits", async () => {
    const { feed, repo } = makeDeps();
    (feed.collect as jest.Mock).mockResolvedValue({
      samples: [],
      sources: [{ source: "GMGN_TRENDING", ok: true, count: 0, errorCode: null, message: null }],
    });
    (repo.getRecentSmartWalletFlows as jest.Mock).mockResolvedValue(new Map());
    (repo.recordScanRun as jest.Mock).mockResolvedValue({ id: "run-cd" });

    const service = new ScannerService(feed, repo);
    const first = await service.triggerScan("bsc", "MANUAL");
    const second = await service.triggerScan("bsc", "MANUAL");

    expect(feed.collect).toHaveBeenCalledTimes(1);
    expect(second.runId).toBe(first.runId);
  });
});
