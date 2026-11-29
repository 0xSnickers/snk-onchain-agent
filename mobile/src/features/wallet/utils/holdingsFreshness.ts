import { useEffect, useState } from 'react';
import type { WalletHoldings } from '@snk/contracts';

/** Matches backend HoldingsService MAX_AGE_MS (3 minutes from balance fetchedAt). */
export const DEFAULT_HOLDINGS_MAX_AGE_MS = 180_000;
const MAX_TIMEOUT_DELAY_MS = 2_147_483_647;

export type HoldingsStaleReason = 'refresh_error' | 'expired' | null;

export interface HoldingsFreshness {
  isStale: boolean;
  isExpired: boolean;
  hasRefreshError: boolean;
  reason: HoldingsStaleReason;
  maxAgeMs: number;
  expiresAtMs: number | null;
}

export function resolveHoldingsMaxAgeMs(
  holdings: Pick<WalletHoldings, 'maxAgeMs'> | undefined,
): number {
  const value = holdings?.maxAgeMs;
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : DEFAULT_HOLDINGS_MAX_AGE_MS;
}

/**
 * Evaluates holdings staleness against both M4 API flags (`stale`, `refreshError`,
 * `maxAgeMs` from `fetchedAt`) and client-side query failure (`queryIsError`).
 */
export function evaluateHoldingsFreshness(
  holdings: WalletHoldings | undefined,
  queryIsError: boolean,
  nowMs = Date.now(),
): HoldingsFreshness {
  if (!holdings) {
    return {
      isStale: false,
      isExpired: false,
      hasRefreshError: false,
      reason: null,
      maxAgeMs: DEFAULT_HOLDINGS_MAX_AGE_MS,
      expiresAtMs: null,
    };
  }

  const maxAgeMs = resolveHoldingsMaxAgeMs(holdings);
  const fetchedAtMs = Date.parse(holdings.fetchedAt);
  const expiresAtMs = Number.isFinite(fetchedAtMs) ? fetchedAtMs + maxAgeMs : null;
  const isExpired = expiresAtMs !== null && nowMs >= expiresAtMs;
  const apiRefreshError =
    typeof holdings.refreshError === 'string' && holdings.refreshError.trim().length > 0;
  const hasRefreshError = queryIsError || apiRefreshError;
  const isApiStale = holdings.stale === true;
  const isStale = hasRefreshError || isApiStale || isExpired;
  const reason: HoldingsStaleReason = hasRefreshError
    ? 'refresh_error'
    : isApiStale || isExpired
      ? 'expired'
      : null;

  return {
    isStale,
    isExpired,
    hasRefreshError,
    reason,
    maxAgeMs,
    expiresAtMs,
  };
}

/**
 * Tracks holdings freshness reactively across local clock progression so a fresh
 * snapshot flips to expired once `Date.now() >= Date.parse(fetchedAt) + maxAgeMs`.
 */
export function useHoldingsFreshness(
  holdings: WalletHoldings | undefined,
  queryIsError: boolean,
): HoldingsFreshness {
  // Keep Date.now() out of render (react-hooks/purity). Until the expiry
  // timeout fires, evaluate the clock at fetchedAt so the snapshot is not
  // treated as expired on the first paint. Bind the tick to fetchedAt so a
  // newer snapshot cannot inherit the previous clock value.
  const [clock, setClock] = useState<{ fetchedAtMs: number; nowMs: number } | null>(null);
  const fetchedAtMs = holdings ? Date.parse(holdings.fetchedAt) : NaN;
  const nowForEval =
    clock !== null && clock.fetchedAtMs === fetchedAtMs
      ? clock.nowMs
      : Number.isFinite(fetchedAtMs)
        ? fetchedAtMs
        : 0;
  const freshness = evaluateHoldingsFreshness(holdings, queryIsError, nowForEval);

  useEffect(() => {
    if (!holdings || !Number.isFinite(fetchedAtMs)) return undefined;
    const expiresAtMs = fetchedAtMs + resolveHoldingsMaxAgeMs(holdings);
    const remainingMs = expiresAtMs - Date.now();
    const delayMs = remainingMs <= 0 ? 0 : Math.min(remainingMs, MAX_TIMEOUT_DELAY_MS);
    const timer = setTimeout(() => {
      setClock({ fetchedAtMs, nowMs: Date.now() });
    }, delayMs);
    if (
      typeof timer === 'object' &&
      timer !== null &&
      'unref' in timer &&
      typeof timer.unref === 'function'
    ) {
      timer.unref();
    }
    return () => clearTimeout(timer);
  }, [holdings, queryIsError, fetchedAtMs]);

  return freshness;
}
