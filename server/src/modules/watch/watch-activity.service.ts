import { Injectable, Optional } from "@nestjs/common";
import type {
  ActiveWatchChain,
  WatchActivityList,
  WatchActivityDirection,
} from "../../../../packages/contracts/src/watch";
import { AppError } from "../../common/http";
import { imageUrl } from "../../common/image-url";
import { WatchActivityRepository } from "./watch-activity.repository";
import { WatchRpcProvider, watchFailure } from "./watch-rpc.provider";
import { WatchWalletActivityQuery } from "./watch-activity.dto";
import { activityCursor, readActivityCursor } from "./watch-activity-cursor";
import { WatchDayRepository } from "./watch-day.repository";
import { watchDayWindow } from "./watch-day-window";
import { WatchDemandTracker } from "./watch-demand";

@Injectable()
export class WatchActivityService {
  constructor(
    private readonly repository: WatchActivityRepository,
    private readonly rpc: WatchRpcProvider,
    @Optional() private readonly dayJobs?: WatchDayRepository,
    @Optional() private readonly demand?: WatchDemandTracker,
  ) {}
  async wallet(id: string, query: WatchWalletActivityQuery) {
    const wallet = await this.repository.wallet(id);
    if (!wallet)
      throw new AppError(
        "WATCH_WALLET_NOT_FOUND",
        "Watched wallet was not found",
        404,
      );
    return this.list(wallet.chain as ActiveWatchChain, query, id);
  }
  async list(
    chain: ActiveWatchChain,
    query: WatchWalletActivityQuery,
    walletId?: string,
  ): Promise<WatchActivityList> {
    const direction = query.direction ?? "ALL";
    const date = query.date;
    const window = date !== undefined ? watchDayWindow(date) : null;
    const scope = {
      chain,
      walletId: walletId ?? null,
      direction,
      ...(date !== undefined ? { date } : {}),
    };
    const after = readActivityCursor(scope, query.cursor);
    const configuration = this.rpc.configuration(chain);
    if (configuration) throw watchFailure(configuration);
    this.demand?.touch(chain);
    const wallets = await this.repository.wallets(chain, walletId);
    // In trade views (TRADE / BUY / SELL), collapse paired native counter-legs
    // (e.g. SELL SOL paired with BUY SOLCAP) so each swap displays as one target-token row.
    const counterLegGuard = {
      NOT: {
        tokenAddress: "native",
        tradeId: { not: null },
        quoteTokenAddress: { not: null },
      },
    };
    const directionWhere =
      direction === "ALL"
        ? {}
        : direction === "TRADE"
          ? { direction: { in: ["BUY", "SELL"] }, ...counterLegGuard }
          : { direction, ...counterLegGuard };

    let collection: WatchActivityList["collection"];
    let pending: boolean;
    let dayWindow: WatchActivityList["dayWindow"];
    let rateLimitedWithCache = false;

    if (window && date !== undefined) {
      const jobs =
        wallets.length && this.dayJobs
          ? await this.dayJobs.ensure(
              wallets.map((w) => w.id),
              date,
              window.from,
              window.to,
            )
          : [];
      const byWallet = new Map(jobs.map((j) => [j.walletId, j]));
      for (const wallet of wallets) {
        const job = byWallet.get(wallet.id);
        const error = job?.errorCode;
        if (!error) continue;
        if (error === "WATCH_RPC_RATE_LIMITED" && job?.lastSuccessAt) {
          rateLimitedWithCache = true;
          continue;
        }
        throw watchFailure(error);
      }
      collection = wallets.map((w) => {
        const job = byWallet.get(w.id);
        const cursor = job?.cursor as {
          before?: string;
          endBlock?: string;
        } | null;
        const complete = Boolean(job?.complete && job?.lastSuccessAt);
        const catchingUp =
          !complete || Boolean(cursor?.before || cursor?.endBlock);
        const nextRunAt =
          job?.nextRunAt && job.nextRunAt.getUTCFullYear() < 9000
            ? job.nextRunAt.toISOString()
            : null;
        return {
          walletId: w.id,
          lastAttemptAt: job?.lastAttemptAt?.toISOString() ?? null,
          lastSuccessAt: job?.lastSuccessAt?.toISOString() ?? null,
          nextRunAt,
          catchingUp,
          complete,
          coveredThrough: job?.coveredThrough?.toISOString() ?? null,
        };
      });
      const allComplete =
        wallets.length > 0 &&
        collection.every((c) => Boolean(c.complete) && !c.catchingUp);
      pending = !allComplete && !rateLimitedWithCache;
      dayWindow = {
        date,
        timeZone: "Asia/Shanghai",
        fromTime: window.from.toISOString(),
        toTime: window.to.toISOString(),
        complete: allComplete,
      };
    } else {
      for (const wallet of wallets) {
        const error = wallet.collectionJob?.errorCode;
        if (!error) continue;
        if (
          error === "WATCH_RPC_RATE_LIMITED" &&
          wallet.collectionJob?.lastSuccessAt
        ) {
          rateLimitedWithCache = true;
          continue;
        }
        throw watchFailure(error);
      }
      collection = wallets.map((w) => ({
        walletId: w.id,
        lastAttemptAt: w.collectionJob?.lastAttemptAt?.toISOString() ?? null,
        lastSuccessAt: w.collectionJob?.lastSuccessAt?.toISOString() ?? null,
        nextRunAt: w.collectionJob?.nextRunAt?.toISOString() ?? null,
        catchingUp: Boolean(
          (
            w.collectionJob?.cursor as {
              before?: string;
              catchingUp?: boolean;
            } | null
          )?.before ||
            (w.collectionJob?.cursor as { catchingUp?: boolean } | null)
              ?.catchingUp,
        ),
      }));
      pending =
        !rateLimitedWithCache &&
        collection.some((c) => !c.lastSuccessAt || c.catchingUp);
    }

    const rows = wallets.length
      ? await this.repository.events({
          chain,
          ...(walletId ? { walletId } : {}),
          ...directionWhere,
          ...(window ? { blockTime: { gte: window.from, lt: window.to } } : {}),
          ...after,
        })
      : [];
    if (rateLimitedWithCache && rows.length === 0)
      throw watchFailure("WATCH_RPC_RATE_LIMITED");
    const page = rows.slice(0, 20);
    return {
      ...scope,
      ...(dayWindow ? { dayWindow } : {}),
      ...(rateLimitedWithCache
        ? { warningCode: "WATCH_RPC_RATE_LIMITED" }
        : {}),
      limit: 20,
      source: "CHAIN_RPC",
      state: !wallets.length
        ? "NO_WALLETS"
        : pending
          ? "COLLECTING"
          : page.length
            ? "READY"
            : "EMPTY",
      fetchedAt:
        collection
          .map((c) => c.lastSuccessAt)
          .filter((s): s is string => Boolean(s))
          .sort()
          .at(-1) ?? null,
      collection,
      coverage: window
        ? chain === "solana"
          ? "SOLANA_DAY_ADDRESS_SIGNATURES"
          : "BSC_DAY_ERC20_LOGS"
        : chain === "solana"
          ? "SOLANA_LATEST_10_THEN_INCREMENTAL"
          : "BSC_RECENT_100_BLOCKS_THEN_INCREMENTAL_ERC20",
      items: page.map((row) => ({
        ...row,
        chain,
        direction: row.direction as WatchActivityDirection,
        blockTime: row.blockTime.toISOString(),
        fetchedAt: row.fetchedAt.toISOString(),
        metadataFetchedAt: row.metadataFetchedAt?.toISOString() ?? null,
        imageUrl: cleanImage(row.imageUrl),
        explorerUrl:
          chain === "solana"
            ? `https://solscan.io/tx/${row.txHash}`
            : `https://bscscan.com/tx/${row.txHash}`,
      })),
      nextCursor: rows.length > 20 ? activityCursor(scope, page[19]) : null,
    };
  }
}
function cleanImage(value: string | null) {
  const safe = imageUrl(value);
  if (!safe) return null;
  const host = new URL(safe).hostname.toLowerCase().replace(/\.$/, "");
  return host === "gmgn.ai" || host.endsWith(".gmgn.ai") ? null : safe;
}
