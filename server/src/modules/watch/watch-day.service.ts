import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from "@nestjs/common";
import { AppError } from "../../common/http";
import { WatchDayRepository } from "./watch-day.repository";
import { WatchDaySolana } from "./watch-day-solana";
import { WatchDayEvm } from "./watch-day-evm";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { WatchTokenMetadataProvider } from "./watch-token-metadata.provider";
import { WatchHistoricalPriceProvider } from "./watch-historical-price.provider";

@Injectable()
export class WatchDayService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private active?: Promise<void>;
  private stopping = false;
  private readonly logger = new Logger(WatchDayService.name);
  constructor(private readonly jobs: WatchDayRepository,
    private readonly solana: WatchDaySolana, private readonly evm: WatchDayEvm,
    private readonly metadata: WatchTokenMetadataProvider,
    @Optional() private readonly historicalPrice?: WatchHistoricalPriceProvider) {}
  onModuleInit() { if (process.env.NODE_ENV !== "test") this.schedule(); }
  async onModuleDestroy() { this.stopping = true; clearTimeout(this.timer); await this.active; }
  private schedule(delay = 1000) {
    if (this.stopping) return;
    this.timer = setTimeout(() => {
      let worked = false;
      this.active = this.tick()
        .then((didWork) => {
          worked = didWork;
        })
        .finally(() => this.schedule(worked ? 250 : 1000));
    }, delay);
    this.timer.unref();
  }
  async tick(): Promise<boolean> {
    try {
      const job = await this.jobs.claim();
      if (!job) return false;
      let result;
      try {
        result = await (job.wallet.chain === "solana" ? this.solana : this.evm).collect(job.wallet.address, job.fromTime, job.toTime, job.cursor);
      } catch (error) {
        await this.jobs.fail(job, error instanceof AppError && error.code.startsWith("WATCH_RPC_") ? error.code : "WATCH_RPC_ERROR");
        return true;
      }
      try {
        await this.metadata.enrich(job.wallet.chain, result.events);
        await this.historicalPrice?.enrich(
          job.wallet.chain as ActiveWatchChain,
          result.events,
        );
        await this.jobs.complete(job, result);
      } catch { await this.jobs.fail(job, "WATCH_STORAGE_ERROR"); }
      return true;
    } catch {
      this.logger.warn("WATCH_STORAGE_ERROR: day collection storage unavailable");
      return false;
    }
  }
}
