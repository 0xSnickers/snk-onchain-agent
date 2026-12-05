import { Injectable } from "@nestjs/common";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";

const ACTIVE_WINDOW_MS = 3 * 60 * 1000;

/** Tracks recent user reads per chain so background collectors poll frequently
 * while the user is actively viewing /watch and drop to low-frequency idle sync
 * when nobody is viewing, preserving free-tier RPC credits.
 */
@Injectable()
export class WatchDemandTracker {
  private readonly lastSeen = new Map<ActiveWatchChain, number>();
  private readonly wsConnected = new Map<ActiveWatchChain, boolean>();

  touch(chain: ActiveWatchChain, now = Date.now()): void {
    this.lastSeen.set(chain, now);
  }

  setRealtimeConnected(chain: ActiveWatchChain, connected: boolean): void {
    this.wsConnected.set(chain, connected);
  }

  isRealtimeConnected(chain: ActiveWatchChain): boolean {
    return this.wsConnected.get(chain) === true;
  }

  isActive(chain: ActiveWatchChain, now = Date.now()): boolean {
    const ts = this.lastSeen.get(chain);
    return ts !== undefined && now - ts <= ACTIVE_WINDOW_MS;
  }

  dayRefreshDelayMs(chain: ActiveWatchChain, now = Date.now()): number {
    if (this.isActive(chain, now)) return 45_000;
    return this.isRealtimeConnected(chain) ? 30 * 60 * 1000 : 10 * 60 * 1000;
  }

  incrementalRefreshDelayMs(chain: ActiveWatchChain, now = Date.now()): number {
    if (this.isActive(chain, now)) return 5 * 60 * 1000;
    return this.isRealtimeConnected(chain) ? 30 * 60 * 1000 : 15 * 60 * 1000;
  }
}
