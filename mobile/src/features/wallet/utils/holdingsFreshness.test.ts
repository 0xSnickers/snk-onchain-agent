import type { WalletHoldings } from '@snk/contracts';
import {
  DEFAULT_HOLDINGS_MAX_AGE_MS,
  evaluateHoldingsFreshness,
  resolveHoldingsMaxAgeMs,
} from './holdingsFreshness';

const BASE_TIME = Date.parse('2026-11-29T03:00:00.000Z');

function makeHoldings(overrides: Partial<WalletHoldings> = {}): WalletHoldings {
  return {
    address: '0x1111111111111111111111111111111111111111',
    scope: 'EVM:0x1111111111111111111111111111111111111111',
    chainId: '56',
    source: 'BSC_RPC',
    addressSource: 'WALLET_STATUS_ADDRESSES',
    coverage: 'NATIVE_ONLY',
    fetchedAt: new Date(BASE_TIME).toISOString(),
    stale: false,
    refreshError: null,
    maxAgeMs: DEFAULT_HOLDINGS_MAX_AGE_MS,
    bnbPriceUsd: '554.86',
    solPriceUsd: '71.66',
    holdersSnapshot: null,
    failures: [],
    assets: [],
    ...overrides,
  };
}

describe('holdingsFreshness', () => {
  it('defaults maxAgeMs to 180000 when omitted or invalid', () => {
    expect(resolveHoldingsMaxAgeMs(undefined)).toBe(180_000);
    expect(resolveHoldingsMaxAgeMs({ maxAgeMs: undefined })).toBe(180_000);
    expect(resolveHoldingsMaxAgeMs({ maxAgeMs: 0 })).toBe(180_000);
    expect(resolveHoldingsMaxAgeMs({ maxAgeMs: -10 })).toBe(180_000);
    expect(resolveHoldingsMaxAgeMs({ maxAgeMs: 60_000 })).toBe(60_000);
  });

  it('returns fresh before fetchedAt + maxAgeMs and expired at the exact boundary', () => {
    const holdings = makeHoldings();
    expect(evaluateHoldingsFreshness(holdings, false, BASE_TIME + 179_999)).toEqual({
      isStale: false,
      isExpired: false,
      hasRefreshError: false,
      reason: null,
      maxAgeMs: 180_000,
      expiresAtMs: BASE_TIME + 180_000,
    });
    expect(evaluateHoldingsFreshness(holdings, false, BASE_TIME + 180_000)).toEqual({
      isStale: true,
      isExpired: true,
      hasRefreshError: false,
      reason: 'expired',
      maxAgeMs: 180_000,
      expiresAtMs: BASE_TIME + 180_000,
    });
  });

  it('marks refresh_error when M4 refreshError is present even if queryIsError is false and age is within 180s', () => {
    const holdings = makeHoldings({
      stale: true,
      refreshError: 'TOKEN_RPC_ERROR',
    });
    const result = evaluateHoldingsFreshness(holdings, false, BASE_TIME + 1_000);
    expect(result.isStale).toBe(true);
    expect(result.isExpired).toBe(false);
    expect(result.hasRefreshError).toBe(true);
    expect(result.reason).toBe('refresh_error');
  });

  it('marks expired when M4 stale is true without refreshError', () => {
    const holdings = makeHoldings({
      stale: true,
      refreshError: null,
    });
    const result = evaluateHoldingsFreshness(holdings, false, BASE_TIME + 1_000);
    expect(result.isStale).toBe(true);
    expect(result.hasRefreshError).toBe(false);
    expect(result.reason).toBe('expired');
  });

  it('marks refresh_error when queryIsError is true on a fresh cached snapshot', () => {
    const holdings = makeHoldings({
      stale: false,
      refreshError: null,
    });
    const result = evaluateHoldingsFreshness(holdings, true, BASE_TIME + 1_000);
    expect(result.isStale).toBe(true);
    expect(result.hasRefreshError).toBe(true);
    expect(result.reason).toBe('refresh_error');
  });

  it('handles undefined holdings and unparseable fetchedAt without throwing', () => {
    expect(evaluateHoldingsFreshness(undefined, true, BASE_TIME)).toMatchObject({
      isStale: false,
      reason: null,
      expiresAtMs: null,
    });
    expect(
      evaluateHoldingsFreshness(makeHoldings({ fetchedAt: 'not-a-date' }), false, BASE_TIME),
    ).toMatchObject({
      isStale: false,
      isExpired: false,
      expiresAtMs: null,
    });
  });
});
