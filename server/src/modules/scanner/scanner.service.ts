import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import type {
  ScannerChain,
  ScannerBoardResponse,
  ScannerMarketRegime,
  ScannerScanTriggerResponse,
  ScannerSignalDetailResponse,
  ScannerSourceStatus,
} from "../../../../packages/contracts/src/scanner";
import { AppError } from "../../common/http";
import { detectTransitionAlerts } from "./scanner-alerts";
import { ScannerAlertsRepository } from "./scanner-alerts.repository";
import { evaluateScanBatch } from "./scanner-engine";
import { ScannerFeedProvider } from "./scanner-feed.provider";
import {
  computeBoardSummary,
  computeShadowSummary,
  filterScannerSignals,
  mapScannerSignalRow,
  mapScannerSnapshotRow,
  sortScannerSignals,
} from "./scanner-mapper";
import { ScannerRepository } from "./scanner.repository";

@Injectable()
export class ScannerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScannerService.name);
  private inflightByChain = new Map<
    ScannerChain,
    Promise<ScannerScanTriggerResponse>
  >();
  private lastManualResultByChain = new Map<
    ScannerChain,
    { atMs: number; result: ScannerScanTriggerResponse }
  >();
  private readonly manualCooldownMs = (() => {
    const raw = process.env.SCANNER_MANUAL_COOLDOWN_MS;
    if (raw === undefined || raw.trim() === "") return 30_000;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 30_000;
  })();
  private timer: NodeJS.Timeout | null = null;
  private readonly autoScanEnabled =
    process.env.NODE_ENV !== "test" &&
    process.env.SCANNER_AUTO_ENABLED !== "false";
  private readonly scanIntervalSec = Math.max(
    60,
    Number(process.env.SCANNER_INTERVAL_SEC || 180),
  );
  private readonly snapshotRetentionDays = Math.min(
    30,
    Math.max(1, Number(process.env.SCANNER_SNAPSHOT_RETENTION_DAYS || 7) || 7),
  );
  private readonly runRetentionDays = Math.min(
    60,
    Math.max(
      this.snapshotRetentionDays,
      Number(process.env.SCANNER_RUN_RETENTION_DAYS || 14) || 14,
    ),
  );
  private lastPruneAtMs = 0;
  private readonly scanCompletedListeners: Array<(chain: ScannerChain) => void> = [];

  constructor(
    private readonly feed: ScannerFeedProvider,
    private readonly repo: ScannerRepository,
    private readonly alertsRepo?: ScannerAlertsRepository,
  ) {}

  onModuleInit() {
    if (!this.autoScanEnabled) return;
    this.timer = setInterval(() => {
      void this.runScheduledSweep();
    }, this.scanIntervalSec * 1000);
    this.timer.unref?.();
  }

  onScanCompleted(listener: (chain: ScannerChain) => void) {
    this.scanCompletedListeners.push(listener);
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async maybePruneExpiredRecords(now = new Date()): Promise<{
    ran: boolean;
    deletedSnapshots: number;
    deletedRuns: number;
  }> {
    const PRUNE_INTERVAL_MS = 6 * 3_600_000;
    if (now.getTime() - this.lastPruneAtMs < PRUNE_INTERVAL_MS) {
      return { ran: false, deletedSnapshots: 0, deletedRuns: 0 };
    }
    this.lastPruneAtMs = now.getTime();
    try {
      const snapCutoff = new Date(
        now.getTime() - this.snapshotRetentionDays * 86_400_000,
      );
      const runCutoff = new Date(
        now.getTime() - this.runRetentionDays * 86_400_000,
      );
      const [deletedSnapshots, deletedRuns] = await Promise.all([
        this.repo.pruneOldSnapshots(snapCutoff),
        this.repo.pruneOldScanRuns(runCutoff),
      ]);
      await this.alertsRepo?.pruneOldAlerts(runCutoff);
      if (deletedSnapshots > 0 || deletedRuns > 0) {
        this.logger.log(
          `Pruned expired scanner records: snapshots=${deletedSnapshots}, runs=${deletedRuns}`,
        );
      }
      return { ran: true, deletedSnapshots, deletedRuns };
    } catch (err) {
      this.logger.warn(
        `Scanner retention prune failed: ${err instanceof Error ? err.message : "unknown"}`,
      );
      return { ran: true, deletedSnapshots: 0, deletedRuns: 0 };
    }
  }

  private async runScheduledSweep() {
    const chains: readonly ScannerChain[] = ["bsc", "solana"];
    for (let i = 0; i < chains.length; i++) {
      const chain = chains[i]!;
      try {
        await this.triggerScan(chain, "SCHEDULED");
      } catch (err) {
        this.logger.warn(
          `Scheduled scanner sweep failed for ${chain}: ${err instanceof Error ? err.message : "unknown"}`,
        );
      }
      // Stagger cross-chain sweeps by 5s to avoid hitting GMGN free-tier burst limits
      if (i < chains.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 5_000));
      }
    }
    await this.maybePruneExpiredRecords();
  }

  async triggerScan(
    chain: ScannerChain,
    trigger: "MANUAL" | "SCHEDULED" = "MANUAL",
  ): Promise<ScannerScanTriggerResponse> {
    const existing = this.inflightByChain.get(chain);
    if (existing) return existing;

    if (trigger === "MANUAL" && this.manualCooldownMs > 0) {
      const recent = this.lastManualResultByChain.get(chain);
      if (recent && Date.now() - recent.atMs < this.manualCooldownMs) {
        return recent.result;
      }
    }

    const task = this.executeScan(chain, trigger)
      .then((res) => {
        if (trigger === "MANUAL") {
          this.lastManualResultByChain.set(chain, {
            atMs: Date.now(),
            result: res,
          });
        }
        return res;
      })
      .finally(() => {
      if (this.inflightByChain.get(chain) === task) {
        this.inflightByChain.delete(chain);
      }
    });
    this.inflightByChain.set(chain, task);
    return task;
  }

  private async executeScan(
    chain: ScannerChain,
    trigger: "MANUAL" | "SCHEDULED",
  ): Promise<ScannerScanTriggerResponse> {
    const startedAt = new Date();
    const oneHourAgo = new Date(startedAt.getTime() - 3_600_000);
    const sixHoursAgo = new Date(startedAt.getTime() - 6 * 3_600_000);

    const smartFlows = await this.repo.getRecentSmartWalletFlows(
      chain,
      oneHourAgo,
    );
    const { samples: primarySamples, sources: primarySources } =
      await this.feed.collect(chain, smartFlows, startedAt);

    const samples = [...primarySamples];
    const sources = [...primarySources];

    // Follow up on active/cooling/recently-invalidated signals that dropped off primary trending feeds
    const twentyFourHoursAgo = new Date(startedAt.getTime() - 24 * 3_600_000);
    const followUpCandidates = this.repo.listFollowUpSignals
      ? await this.repo.listFollowUpSignals(chain, twentyFourHoursAgo, 30)
      : [];
    const seenInPrimary = new Set(samples.map((s) => s.tokenAddressNormalized));
    const missingFollowUps = followUpCandidates.filter(
      (seed) => !seenInPrimary.has(seed.tokenAddressNormalized),
    );
    if (missingFollowUps.length > 0 && this.feed.collectFollowUp) {
      const followUp = await this.feed.collectFollowUp(
        chain,
        missingFollowUps,
        smartFlows,
        startedAt,
      );
      samples.push(...followUp.samples);
      sources.push(followUp.source);

      if (followUp.source.ok && this.repo.invalidateStaleSignals) {
        const returnedNorms = new Set(
          followUp.samples.map((item) => item.tokenAddressNormalized),
        );
        const staleCutoffMs = startedAt.getTime() - 4 * 3_600_000;
        const staleMissingIds = missingFollowUps
          .filter(
            (seed) =>
              (seed.state === "ACTIVE_PLATINUM" ||
                seed.state === "ACTIVE_SILVER" ||
                seed.state === "COOLING") &&
              !returnedNorms.has(seed.tokenAddressNormalized) &&
              seed.lastEvaluatedAt.getTime() <= staleCutoffMs,
          )
          .map((seed) => seed.id);
        if (staleMissingIds.length > 0) {
          await this.repo.invalidateStaleSignals(
            staleMissingIds,
            startedAt,
            "FEED_PAIR_MISSING",
          );
        }
      }
    }

    const okSources = sources.filter((s) => s.ok).length;
    const status: "SUCCEEDED" | "PARTIAL" | "FAILED" =
      okSources === 0
        ? "FAILED"
        : okSources < sources.length
          ? "PARTIAL"
          : "SUCCEEDED";

    let marketRegime: ScannerMarketRegime = "NORMAL";
    let passedGateCount = 0;
    let activeCount = 0;
    let platinumCount = 0;
    let silverCount = 0;

    if (samples.length > 0) {
      const normAddresses = samples.map((s) => s.tokenAddressNormalized);
      const [historyByToken, existingByToken] = await Promise.all([
        this.repo.getRecentSnapshotsByTokens(chain, normAddresses, sixHoursAgo),
        this.repo.getExistingSignalsByTokens(chain, normAddresses),
      ]);

      const batch = evaluateScanBatch(
        samples,
        historyByToken,
        existingByToken,
        startedAt,
      );
      marketRegime = batch.marketRegime;
      passedGateCount = batch.evaluated.filter(
        (e) => e.state !== "BLOCKED_GATE",
      ).length;
      platinumCount = batch.evaluated.filter(
        (e) => e.state === "ACTIVE_PLATINUM",
      ).length;
      silverCount = batch.evaluated.filter(
        (e) => e.state === "ACTIVE_SILVER",
      ).length;
      activeCount = platinumCount + silverCount;

      await this.repo.saveSnapshots(samples);
      const signalIds = await this.repo.upsertSignals(batch.evaluated, startedAt);
      const pendingAlerts = detectTransitionAlerts(
        batch.evaluated,
        existingByToken,
        signalIds,
      );
      await this.alertsRepo?.recordWithCooldown(pendingAlerts, startedAt);
    }

    const finishedAt = new Date();
    const run = await this.repo.recordScanRun({
      chain,
      trigger,
      status,
      marketRegime,
      universeCount: samples.length,
      passedGateCount,
      activeCount,
      platinumCount,
      silverCount,
      sources,
      startedAt,
      finishedAt,
    });

    for (const listener of this.scanCompletedListeners) {
      try {
        listener(chain);
      } catch {
        // Isolate downstream listener errors
      }
    }
    const board = await this.getBoard(chain);
    return {
      runId: run.id,
      chain,
      status,
      marketRegime,
      universeCount: samples.length,
      passedGateCount,
      activeCount,
      platinumCount,
      silverCount,
      sources,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      board,
    };
  }

  async getBoard(
    chain: ScannerChain,
    stateFilter?: string,
    stageFilter?: string,
  ): Promise<ScannerBoardResponse> {
    const [rows, latestRun, recentAlerts, unreadAlertCount] = await Promise.all([
      this.repo.listSignals(chain, 100),
      this.repo.latestScanRun(chain),
      this.alertsRepo ? this.alertsRepo.listRecent(chain, 12) : Promise.resolve([]),
      this.alertsRepo ? this.alertsRepo.countUnread(chain) : Promise.resolve(0),
    ]);
    const sorted = sortScannerSignals(rows.map(mapScannerSignalRow));
    const sources = Array.isArray(latestRun?.sourcesJson)
      ? (latestRun.sourcesJson as unknown as ScannerSourceStatus[])
      : [];
    const lastScanDurationMs = latestRun
      ? Math.max(0, latestRun.finishedAt.getTime() - latestRun.startedAt.getTime())
      : null;
    return {
      chain,
      marketRegime:
        (latestRun?.marketRegime as ScannerMarketRegime | undefined) ?? "NORMAL",
      lastScanAt: latestRun?.finishedAt.toISOString() ?? null,
      lastScanDurationMs,
      autoScanEnabled: this.autoScanEnabled,
      scanIntervalSec: this.scanIntervalSec,
      snapshotRetentionDays: this.snapshotRetentionDays,
      unreadAlertCount,
      recentAlerts,
      summary: computeBoardSummary(sorted),
      shadowStats: computeShadowSummary(sorted),
      sources,
      items: filterScannerSignals(sorted, stateFilter, stageFilter),
    };
  }

  markAlertRead(id: string) {
    return this.alertsRepo ? this.alertsRepo.markRead(id) : Promise.resolve({ read: true as const });
  }

  markAllAlertsRead(chain: ScannerChain) {
    return this.alertsRepo ? this.alertsRepo.markAllRead(chain) : Promise.resolve({ updated: 0 });
  }

  async getSignalDetail(id: string): Promise<ScannerSignalDetailResponse> {
    const row = await this.repo.findSignalById(id);
    if (!row) throw new AppError("SCANNER_SIGNAL_NOT_FOUND", "Scanner signal not found", 404);
    const snaps = await this.repo.listSignalSnapshots(row.chain, row.tokenAddressNormalized, 30);
    return {
      signal: mapScannerSignalRow(row),
      snapshots: snaps.reverse().map(mapScannerSnapshotRow),
    };
  }
}
