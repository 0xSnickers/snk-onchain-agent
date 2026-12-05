import { renderHook, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { watchKeys } from './useWatchData';
import { resetWatchStreamHubForTest } from '../utils/watchStreamHub';
import { useWatchStream } from './useWatchStream';

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  url: string;
  closed = false;
  private listeners = new Map<string, ((ev: MessageEvent) => void)[]>();

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, fn: (ev: MessageEvent) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  removeEventListener(type: string, fn: (ev: MessageEvent) => void) {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((f) => f !== fn),
    );
  }
  emit(type: string, data: unknown) {
    const ev = { data: JSON.stringify(data) } as MessageEvent;
    for (const fn of this.listeners.get(type) ?? []) fn(ev);
  }
  close() {
    this.closed = true;
  }
}

describe('useWatchStream', () => {
  const originalEventSource = globalThis.EventSource;

  beforeEach(() => {
    resetWatchStreamHubForTest();
    FakeEventSource.instances = [];
    Object.defineProperty(globalThis, 'EventSource', {
      configurable: true,
      value: FakeEventSource,
    });
  });

  afterEach(() => {
    resetWatchStreamHubForTest();
    Object.defineProperty(globalThis, 'EventSource', {
      configurable: true,
      value: originalEventSource,
    });
  });

  it('multiplexes multiple subscribers over a single /watch/stream EventSource and closes when all unmount', async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');
    const onTradeA = jest.fn();
    const onTradeB = jest.fn();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const hookA = await renderHook(
      () => useWatchStream({ chain: 'bsc', enabled: true, onTrade: onTradeA }),
      { wrapper },
    );
    const hookB = await renderHook(
      () => useWatchStream({ chain: 'bsc', enabled: true, onTrade: onTradeB }),
      { wrapper },
    );

    // Both mounted screens share ONE EventSource connection to avoid HTTP/1.1 6-socket exhaustion
    expect(FakeEventSource.instances).toHaveLength(1);
    const es = FakeEventSource.instances[0]!;
    expect(es.url).toContain('/watch/stream');

    await act(async () => {
      es.emit('activity', {
        chain: 'bsc',
        walletId: 'w-1',
        date: '2026-11-28',
        insertedCount: 2,
        tradeCount: 1,
        latestTrade: {
          direction: 'BUY',
          tokenSymbol: 'Member',
          valueUsd: '27.39',
          quoteAmountUi: '0.05',
          quoteTokenSymbol: 'BNB',
        },
        emittedAt: '2026-11-28T02:10:00.000Z',
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: watchKeys.activityChain('bsc') });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: watchKeys.radarChain('bsc') });
    expect(onTradeA).toHaveBeenCalledTimes(1);
    expect(onTradeB).toHaveBeenCalledTimes(1);

    await act(async () => {
      await hookA.unmount();
    });
    expect(es.closed).toBe(false);

    await act(async () => {
      await hookB.unmount();
    });
    expect(es.closed).toBe(true);
  });
});
