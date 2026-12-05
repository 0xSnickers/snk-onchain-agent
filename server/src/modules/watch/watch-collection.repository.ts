import { Injectable, Optional } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { PrismaService } from "../../prisma/prisma.service";
import type { CollectionResult } from "./watch-adapter";
import { WatchDemandTracker } from "./watch-demand";
import { WatchStreamBus } from "./watch-stream.bus";

import { enrichWatchEvents } from "./watch-event-enrichment";
import { upgradeWatchSwaps } from "./watch-swap-upgrade";

@Injectable()
export class WatchCollectionRepository {
  constructor(
    private readonly db: PrismaService,
    @Optional() private readonly demand?: WatchDemandTracker,
    @Optional() private readonly stream?: WatchStreamBus,
  ) {}
  claim() {
    return this.db.$transaction(async (tx) => {
      // All claimers serialize here; at most one unexpired wallet job exists globally.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(709123, 1)`;
      await tx.$executeRaw`INSERT INTO "WatchCollectionJob" ("walletId")
        SELECT "id" FROM "WatchedWallet" WHERE "chain" IN ('bsc', 'solana')
        ON CONFLICT DO NOTHING`;
      const now = new Date();
      if (
        await tx.watchDayJob.count({
          where: {
            OR: [
              { lockedUntil: { gt: now } },
              { complete: false, nextRunAt: { lte: now } },
            ],
          },
        })
      )
        return null;
      if (
        await tx.watchCollectionJob.count({
          where: { lockedUntil: { gt: now } },
        })
      )
        return null;
      const job = await tx.watchCollectionJob.findFirst({
        where: { nextRunAt: { lte: now } },
        include: { wallet: true },
        orderBy: [{ nextRunAt: "asc" }, { walletId: "asc" }],
      });
      if (!job) return null;
      const leaseToken = randomUUID();
      await tx.watchCollectionJob.update({
        where: { walletId: job.walletId },
        data: {
          leaseToken,
          lockedUntil: new Date(Date.now() + 120000),
          lastAttemptAt: now,
          nextRunAt: new Date(Date.now() + 120000),
        },
      });
      return { ...job, leaseToken };
    });
  }
  async complete(
    walletId: string,
    leaseToken: string,
    chain: string,
    result: CollectionResult,
  ) {
    const outcome = await this.db.$transaction(async (tx) => {
      // Fence stale workers before inserting events or advancing the checkpoint.
      const changed = await tx.watchCollectionJob.updateMany({
        where: {
          walletId,
          leaseToken,
          lockedUntil: { gt: new Date() },
        },
        data: {
          cursor: result.cursor,
          attempts: 0,
          errorCode: null,
          lastSuccessAt: new Date(),
          nextRunAt: new Date(
            Date.now() +
              (result.catchUp
                ? 1000
                : (this.demand?.incrementalRefreshDelayMs(
                    chain as ActiveWatchChain,
                  ) ?? 300_000)),
          ),
          leaseToken: null,
          lockedUntil: null,
        },
      });
      if (!changed.count) return { committed: false, inserted: 0, upgraded: 0 };
      const inserted = result.events.length
        ? (
            await tx.watchedWalletEvent.createMany({
              data: result.events.map((e) => ({
                ...e,
                walletId,
                chain,
                fetchedAt: new Date(),
              })),
              skipDuplicates: true,
            })
          ).count
        : 0;
      const upgraded = await upgradeWatchSwaps(
        tx,
        walletId,
        chain,
        result.events,
      );
      await enrichWatchEvents(tx, walletId, chain, result.events);
      return { committed: true, inserted, upgraded };
    });
    if (outcome.committed && (outcome.inserted > 0 || outcome.upgraded > 0)) {
      this.stream?.publishBatch(
        chain as ActiveWatchChain,
        walletId,
        result.events,
        outcome.inserted,
      );
    }
    return outcome.committed;
  }
  async fail(
    walletId: string,
    leaseToken: string,
    attempts: number,
    errorCode: string,
  ) {
    await this.db.watchCollectionJob.updateMany({
      where: { walletId, leaseToken },
      data: {
        attempts: { increment: 1 },
        errorCode,
        leaseToken: null,
        lockedUntil: null,
        nextRunAt: new Date(Date.now() + retryDelay(attempts)),
      },
    });
  }
}
export function retryDelay(attempts: number) {
  return Math.min(900000, 15000 * 2 ** Math.min(attempts, 6));
}
export type ClaimedWatchJob = Prisma.PromiseReturnType<
  WatchCollectionRepository["claim"]
>;
