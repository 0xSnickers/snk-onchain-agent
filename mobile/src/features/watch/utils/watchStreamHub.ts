import type { ActiveWatchChain, WatchStreamUpdate } from '@snk/contracts';
import { env } from '@/config/env';

export type WatchStreamStatus = 'connecting' | 'live' | 'reconnecting' | 'paused';

export interface WatchStreamSubscriber {
  chain: ActiveWatchChain;
  onActivity: (update: WatchStreamUpdate) => void;
  onStatus: (status: WatchStreamStatus) => void;
  onVisibleReconnect?: () => void;
}

/**
 * Tab-level singleton SSE hub for `/watch/stream`.
 *
 * Browsers enforce a 6-connection HTTP/1.1 limit per origin across all tabs.
 * Keeping at most ONE EventSource per visible tab — and closing it while the
 * tab is hidden or unloading — prevents Expo Router stacked screens and
 * background tabs from starving normal API requests (such as `/market/kline`).
 */
class WatchStreamHub {
  private subscribers = new Set<WatchStreamSubscriber>();
  private source: EventSource | null = null;
  private status: WatchStreamStatus = 'connecting';
  private lifecycleBound = false;

  subscribe(sub: WatchStreamSubscriber): () => void {
    this.subscribers.add(sub);
    this.bindLifecycle();

    if (this.source && this.status === 'live') {
      sub.onStatus('live');
    } else if (!this.isDocumentHidden()) {
      this.ensureConnected();
    }

    return () => {
      this.subscribers.delete(sub);
      if (this.subscribers.size === 0) {
        this.closeSource();
        this.unbindLifecycle();
      }
    };
  }

  resetForTest(): void {
    this.subscribers.clear();
    this.closeSource();
    this.unbindLifecycle();
    this.status = 'connecting';
  }

  private isDocumentHidden(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  }

  private setStatus(next: WatchStreamStatus): void {
    this.status = next;
    for (const sub of this.subscribers) {
      sub.onStatus(next);
    }
  }

  private ensureConnected(): void {
    if (this.source || this.subscribers.size === 0 || this.isDocumentHidden()) return;
    const EventSourceCtor = globalThis.EventSource;
    if (typeof EventSourceCtor !== 'function') return;

    const base = env.apiBaseUrl.replace(/\/+$/, '');
    const url = `${base}/watch/stream`;
    const source = new EventSourceCtor(url);
    this.source = source;
    this.status = 'connecting';

    source.addEventListener('connected', this.handleConnected as EventListener);
    source.addEventListener('open', this.handleConnected as EventListener);
    source.addEventListener('error', this.handleError as EventListener);
    source.addEventListener('activity', this.handleActivity as EventListener);
  }

  private closeSource(): void {
    const source = this.source;
    if (!source) return;
    this.source = null;
    source.removeEventListener('connected', this.handleConnected as EventListener);
    source.removeEventListener('open', this.handleConnected as EventListener);
    source.removeEventListener('error', this.handleError as EventListener);
    source.removeEventListener('activity', this.handleActivity as EventListener);
    source.close();
  }

  private handleConnected = (): void => {
    this.setStatus('live');
  };

  private handleError = (): void => {
    if (!this.source) return;
    this.setStatus('reconnecting');
  };

  private handleActivity = (event: MessageEvent): void => {
    let payload: WatchStreamUpdate | null = null;
    try {
      payload = JSON.parse(String(event.data)) as WatchStreamUpdate;
    } catch {
      return;
    }
    if (!payload) return;
    if (this.status !== 'live') this.setStatus('live');
    for (const sub of this.subscribers) {
      if (sub.chain === payload.chain) {
        sub.onActivity(payload);
      }
    }
  };

  private handleVisibilityChange = (): void => {
    if (this.isDocumentHidden()) {
      this.closeSource();
      return;
    }
    if (this.subscribers.size > 0) {
      this.ensureConnected();
      for (const sub of this.subscribers) {
        sub.onVisibleReconnect?.();
      }
    }
  };

  private handlePageHide = (): void => {
    this.closeSource();
  };

  private bindLifecycle(): void {
    if (this.lifecycleBound) return;
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', this.handlePageHide);
      window.addEventListener('beforeunload', this.handlePageHide);
    }
    this.lifecycleBound = true;
  }

  private unbindLifecycle(): void {
    if (!this.lifecycleBound) return;
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pagehide', this.handlePageHide);
      window.removeEventListener('beforeunload', this.handlePageHide);
    }
    this.lifecycleBound = false;
  }
}

const hub = new WatchStreamHub();

export function subscribeWatchStream(sub: WatchStreamSubscriber): () => void {
  return hub.subscribe(sub);
}

export function resetWatchStreamHubForTest(): void {
  hub.resetForTest();
}
