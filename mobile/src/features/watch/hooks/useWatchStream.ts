import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import type { ActiveWatchChain, WatchStreamUpdate } from '@snk/contracts';
import { usd } from '@/utils/format';
import {
  subscribeWatchStream,
  type WatchStreamStatus,
} from '../utils/watchStreamHub';
import { watchKeys } from './useWatchData';

export type { WatchStreamStatus };

export interface UseWatchStreamOptions {
  chain: ActiveWatchChain;
  enabled: boolean;
  paused?: boolean;
  onTrade?: (update: WatchStreamUpdate) => void;
  onStatusChange?: (status: WatchStreamStatus) => void;
}

const NATIVE_FALLBACK_POLL_MS = 15_000;

export function formatLiveTradeToast(
  chain: ActiveWatchChain,
  update: WatchStreamUpdate,
  t: TFunction,
): string | null {
  const trade = update.latestTrade;
  if (!trade) return null;
  const dirLabel =
    trade.direction === 'BUY'
      ? t('watch.activity.directions.BUY')
      : t('watch.activity.directions.SELL');
  const symbol = trade.tokenSymbol || (chain === 'solana' ? 'SOL' : 'BNB');
  const usdNum = trade.valueUsd != null ? Number(trade.valueUsd) : NaN;
  const amount = Number.isFinite(usdNum) && usdNum > 0 ? ` · ${usd(trade.valueUsd)}` : '';
  return t('watch.toast.liveTrade', { direction: dirLabel, symbol, amount });
}

/** Subscribes to the shared local SSE hub (`/watch/stream`) so newly persisted
 * trades push directly into the TanStack Query cache without exhausting the
 * browser's HTTP/1.1 per-origin connection limit.
 */
export function useWatchStream({
  chain,
  enabled,
  paused = false,
  onTrade,
  onStatusChange,
}: UseWatchStreamOptions) {
  const queryClient = useQueryClient();
  const onTradeRef = useRef(onTrade);
  const onStatusRef = useRef(onStatusChange);
  const pausedRef = useRef(paused);

  useEffect(() => {
    onTradeRef.current = onTrade;
  }, [onTrade]);

  useEffect(() => {
    onStatusRef.current = onStatusChange;
  }, [onStatusChange]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    if (!enabled) return undefined;

    if (typeof globalThis.EventSource === 'function') {
      return subscribeWatchStream({
        chain,
        onStatus: (status) => onStatusRef.current?.(status),
        onActivity: (payload) => {
          if (!pausedRef.current) {
            void queryClient.invalidateQueries({ queryKey: watchKeys.activityChain(chain) });
            void queryClient.invalidateQueries({ queryKey: watchKeys.radarChain(chain) });
          }
          if (payload.latestTrade) {
            onTradeRef.current?.(payload);
          }
        },
        onVisibleReconnect: () => {
          if (!pausedRef.current) {
            void queryClient.invalidateQueries({ queryKey: watchKeys.activityChain(chain) });
            void queryClient.invalidateQueries({ queryKey: watchKeys.radarChain(chain) });
          }
        },
      });
    }

    if (process.env.NODE_ENV === 'test') return undefined;
    // Native runtime fallback (no browser EventSource): lightweight local DB poll.
    const timer = setInterval(() => {
      if (!pausedRef.current) {
        void queryClient.invalidateQueries({ queryKey: watchKeys.activityChain(chain) });
        void queryClient.invalidateQueries({ queryKey: watchKeys.radarChain(chain) });
      }
    }, NATIVE_FALLBACK_POLL_MS);
    return () => clearInterval(timer);
  }, [chain, enabled, queryClient]);
}
