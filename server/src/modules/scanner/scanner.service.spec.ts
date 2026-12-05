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
});
