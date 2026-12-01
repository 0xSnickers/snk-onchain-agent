import { useEffect, useState } from 'react';
import type { WalletHoldings } from '@snk/contracts';
import {
  evaluateHoldingsFreshness,
  resolveHoldingsMaxAgeMs,
  type HoldingsFreshness,
} from '../utils/holdingsFreshness';

const MAX_TIMEOUT_DELAY_MS = 2_147_483_647;

function unrefTimer(timer: ReturnType<typeof setTimeout>): void {
  if (
    typeof timer === 'object' &&
    timer !== null &&
    'unref' in timer &&
    typeof timer.unref === 'function'
  ) {
    timer.unref();
  }
}

/**
 * Tracks holdings freshness reactively across local clock progression so a
 * snapshot is evaluated against the real clock on first paint (never flashing
 * fresh when already expired on remount) and flips to expired once
 * `Date.now() >= Date.parse(fetchedAt) + maxAgeMs`.
 */
export function useHoldingsFreshness(
  holdings: WalletHoldings | undefined,
  queryIsError: boolean,
): HoldingsFreshness {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const fetchedAtMs = holdings ? Date.parse(holdings.fetchedAt) : NaN;
  const maxAgeMs = resolveHoldingsMaxAgeMs(holdings);
  const freshness = evaluateHoldingsFreshness(holdings, queryIsError, nowMs);

  useEffect(() => {
    if (!Number.isFinite(fetchedAtMs)) return undefined;
    const expiresAtMs = fetchedAtMs + maxAgeMs;
    const remainingMs = expiresAtMs - Date.now();

    if (remainingMs <= 0) {
      if (nowMs >= expiresAtMs) return undefined;
      const syncTimer = setTimeout(() => {
        setNowMs(Date.now());
      }, 0);
      unrefTimer(syncTimer);
      return () => clearTimeout(syncTimer);
    }

    const delayMs = Math.min(remainingMs, MAX_TIMEOUT_DELAY_MS);
    const timer = setTimeout(() => {
      setNowMs(Date.now());
    }, delayMs);
    unrefTimer(timer);
    return () => clearTimeout(timer);
  }, [fetchedAtMs, maxAgeMs, nowMs]);

  return freshness;
}
