import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { WatchTokenMetadataProvider } from "./watch-token-metadata.provider";
import { WatchHistoricalPriceProvider } from "./watch-historical-price.provider";
import { AppError } from "../../common/http";
import type { CollectionResult } from "./watch-adapter";
import { WatchCollectionRepository } from "./watch-collection.repository";
import { WatchEvmAdapter } from "./watch-evm.adapter";
import { WatchSolanaAdapter } from "./watch-solana.adapter";

@Injectable()
export class WatchCollectorService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private stopping = false;
  private active?: Promise<void>;
  private readonly logger = new Logger(WatchCollectorService.name);
  constructor(
    private readonly jobs: WatchCollectionRepository,
    private readonly evm: WatchEvmAdapter,
    private readonly solana: WatchSolanaAdapter,
    @Optional() private readonly metadata?: WatchTokenMetadataProvider,
    @Optional() private readonly historicalPrice?: WatchHistoricalPriceProvider,
  ) {}
  onModuleInit() {
    if (process.env.NODE_ENV === "test") return;
    this.schedule(1000);
  }
  async onModuleDestroy() {
    this.stopping = true;
    clearTimeout(this.timer);
    await this.active;
  }
  private schedule(delay: number) {
    if (this.stopping) return;
    this.timer = setTimeout(() => {
      this.active = this.tick().finally(() => this.schedule(1000));
    }, delay);
    this.timer.unref();
  }
  async tick() {
    try {
      const job = await this.jobs.claim();
      if (!job) return;
      const chain = job.wallet.chain as ActiveWatchChain;
      let result: CollectionResult;
      try {
        result = await (chain === "solana" ? this.solana : this.evm).collect(
          job.wallet.address,
          job.cursor,
        );
      } catch (error) {
        const code =
          error instanceof AppError && error.code.startsWith("WATCH_RPC_")
            ? error.code
            : "WATCH_RPC_ERROR";
        await this.jobs.fail(job.walletId, job.leaseToken, job.attempts, code);
        return;
      }
      try {
        await this.metadata?.enrich(chain, result.events);
        await this.historicalPrice?.enrich(chain, result.events);
        await this.jobs.complete(job.walletId, job.leaseToken, chain, result);
      } catch {
        await this.jobs.fail(
          job.walletId,
          job.leaseToken,
          job.attempts,
          "WATCH_STORAGE_ERROR",
        );
      }
    } catch {
      // Never emit exception messages/stacks, provider responses or environment URLs.
      this.logger.warn("WATCH_STORAGE_ERROR: collection storage unavailable");
    }
  }
}
