import type { WalletHoldings } from '@snk/contracts';

/** Matches backend HoldingsService MAX_AGE_MS (3 minutes from balance fetchedAt). */
export const DEFAULT_HOLDINGS_MAX_AGE_MS = 180_000;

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
