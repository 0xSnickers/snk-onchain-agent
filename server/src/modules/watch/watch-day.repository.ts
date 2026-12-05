import { Injectable, Optional } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { PrismaService } from "../../prisma/prisma.service";
import { WatchDemandTracker } from "./watch-demand";
import { currentWatchDate, watchDayWindow } from "./watch-day-window";
import { enrichWatchEvents } from "./watch-event-enrichment";
import { upgradeWatchSwaps } from "./watch-swap-upgrade";
import { WatchStreamBus } from "./watch-stream.bus";
import { retryDelay } from "./watch-collection.repository";
import type { DayResult } from "./watch-day-solana";

@Injectable()
export class WatchDayRepository {
  constructor(
    private readonly db: PrismaService,
    @Optional() private readonly demand?: WatchDemandTracker,
    @Optional() private readonly stream?: WatchStreamBus,
  ) {}
  async ensure(walletIds: string[], date: string, from: Date, to: Date) {
    await this.db.watchDayJob.createMany({
      data: walletIds.map(walletId => ({ walletId, date, fromTime: from, toTime: to,
        nextRunAt: new Date(Math.max(Date.now(), from.getTime())) })),
      skipDuplicates: true,
    });
    const now = Date.now();
    // If the user opened/refreshed today while a job was sleeping in idle mode,
    // wake it up (respecting a 15s cooldown since last attempt and active rate-limit backoff).
    await this.db.watchDayJob.updateMany({
      where: {
        walletId: { in: walletIds },
        date,
        lockedUntil: null,
        errorCode: null,
        coveredThrough: { lt: to },
        nextRunAt: { gt: new Date(now + 60_000), lt: new Date("9000-01-01T00:00:00Z") },
        OR: [
          { lastAttemptAt: null },
          { lastAttemptAt: { lte: new Date(now - 15_000) } },
        ],
      },
      data: { nextRunAt: new Date(now) },
    });
    return this.db.watchDayJob.findMany({ where: { walletId: { in: walletIds }, date }, orderBy: { walletId: "asc" } });
  }
  async wakeForRealtime(walletId: string, delayMs = 0) {
    const date = currentWatchDate();
    const { from, to } = watchDayWindow(date);
    const target = new Date(Date.now() + Math.max(0, delayMs));
    await this.db.watchDayJob.createMany({
      data: [{ walletId, date, fromTime: from, toTime: to, nextRunAt: target }],
      skipDuplicates: true,
    });
    await this.db.watchDayJob.updateMany({
      where: {
        walletId,
        date,
        lockedUntil: null,
        errorCode: null,
        nextRunAt: { gt: target, lt: new Date("9000-01-01T00:00:00Z") },
      },
      data: { nextRunAt: target },
    });
  }
  claim() {
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(709123, 1)`;
      const now = new Date();
      if (await tx.watchCollectionJob.count({ where: { lockedUntil: { gt: now } } }) ||
          await tx.watchDayJob.count({ where: { lockedUntil: { gt: now } } })) return null;
      const job = await tx.watchDayJob.findFirst({
        where: { nextRunAt: { lte: now } }, include: { wallet: true },
        orderBy: [{ nextRunAt: "asc" }, { walletId: "asc" }, { date: "asc" }],
      });
      if (!job) return null;
      const leaseToken = randomUUID();
      await tx.watchDayJob.update({ where: { walletId_date: { walletId: job.walletId, date: job.date } },
        data: { leaseToken, lockedUntil: new Date(Date.now() + 600000),
          nextRunAt: new Date(Date.now() + 600000), lastAttemptAt: now } });
      return { ...job, leaseToken };
    });
  }
  async complete(job: DayJob, result: DayResult) {
    const outcome = await this.db.$transaction(async tx => {
      const changed = await tx.watchDayJob.updateMany({
        where: { walletId: job.walletId, date: job.date, leaseToken: job.leaseToken, lockedUntil: { gt: new Date() } },
        data: { cursor: result.cursor, complete: result.complete && result.coveredThrough >= job.fromTime,
          coveredThrough: result.coveredThrough, lastSuccessAt: new Date(),
          nextRunAt: result.complete && result.coveredThrough >= job.toTime
            ? new Date("9999-01-01T00:00:00Z")
            : new Date(
                Date.now() +
                  (result.complete
                    ? (this.demand?.dayRefreshDelayMs(
                        job.wallet.chain as ActiveWatchChain,
                      ) ?? 45_000)
                    : 250),
              ),
          attempts: 0, errorCode: null, leaseToken: null, lockedUntil: null },
      });
      if (!changed.count) return { committed: false, inserted: 0, upgraded: 0 };
      const inserted = result.events.length
        ? (await tx.watchedWalletEvent.createMany({
            data: result.events.map(e => ({ ...e, walletId: job.walletId, chain: job.wallet.chain, fetchedAt: new Date() })),
            skipDuplicates: true,
          })).count
        : 0;
      const upgraded = await upgradeWatchSwaps(tx, job.walletId, job.wallet.chain, result.events);
      await enrichWatchEvents(tx, job.walletId, job.wallet.chain, result.events);
      return { committed: true, inserted, upgraded };
    });
    if (outcome.committed && (outcome.inserted > 0 || outcome.upgraded > 0)) {
      this.stream?.publishBatch(
        job.wallet.chain as ActiveWatchChain,
        job.walletId,
        result.events,
        outcome.inserted,
        job.date,
      );
    }
    return outcome.committed;
  }
  async fail(job: DayJob, errorCode: string) {
    await this.db.watchDayJob.updateMany({
      where: { walletId: job.walletId, date: job.date, leaseToken: job.leaseToken },
      data: { errorCode, complete: false, attempts: { increment: 1 }, leaseToken: null, lockedUntil: null,
        nextRunAt: errorCode === "WATCH_RPC_RATE_LIMITED"
          ? new Date(Date.now() + Math.max(60000, retryDelay(job.attempts)))
          : new Date(Date.now() + retryDelay(job.attempts)) },
    });
  }
}
export type DayJob = NonNullable<Awaited<ReturnType<WatchDayRepository["claim"]>>>;
