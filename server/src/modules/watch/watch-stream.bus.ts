import { Injectable } from "@nestjs/common";
import { EventEmitter } from "node:events";
import type {
  ActiveWatchChain,
  WatchStreamUpdate,
} from "../../../../packages/contracts/src/watch";
import type { CollectedEvent } from "./watch-adapter";
import { currentWatchDate } from "./watch-day-window";
import { isVerifiedWatchSwap } from "./watch-swap-upgrade";

const TOPIC = "watch:activity";

/** In-process event bus pushing newly persisted watch events to local SSE clients. */
@Injectable()
export class WatchStreamBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  publishBatch(
    chain: ActiveWatchChain,
    walletId: string,
    events: CollectedEvent[],
    insertedCount: number,
    date?: string,
  ): void {
    const trades = events
      .filter(
        (e) =>
          isVerifiedWatchSwap(chain, e) &&
          !(e.tokenAddress === "native" && e.tradeId && e.quoteTokenAddress),
      )
      .sort(
        (a, b) =>
          new Date(b.blockTime).getTime() - new Date(a.blockTime).getTime(),
      );
    const newest = trades[0];
    const update: WatchStreamUpdate = {
      chain,
      walletId,
      date: date ?? currentWatchDate(),
      insertedCount,
      tradeCount: trades.length,
      latestTrade: newest
        ? {
            direction: newest.direction as "BUY" | "SELL",
            tokenSymbol: newest.tokenSymbol ?? null,
            valueUsd: newest.valueUsd ?? null,
            quoteAmountUi: newest.quoteAmountUi ?? null,
            quoteTokenSymbol: newest.quoteTokenSymbol ?? null,
          }
        : null,
      emittedAt: new Date().toISOString(),
    };
    this.emitter.emit(TOPIC, update);
  }

  subscribe(
    chain: ActiveWatchChain | undefined,
    listener: (update: WatchStreamUpdate) => void,
  ): () => void {
    const wrapped = (update: WatchStreamUpdate) => {
      if (chain && update.chain !== chain) return;
      listener(update);
    };
    this.emitter.on(TOPIC, wrapped);
    return () => {
      this.emitter.off(TOPIC, wrapped);
    };
  }
}
