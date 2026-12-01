import { act, render } from '@testing-library/react-native';
import type { WalletHoldings } from '@snk/contracts';
import {
  DEFAULT_HOLDINGS_MAX_AGE_MS,
  type HoldingsFreshness,
} from '../utils/holdingsFreshness';
import { useHoldingsFreshness } from './useHoldingsFreshness';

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

async function renderHookProbe(
  initialHoldings: WalletHoldings | undefined,
  initialQueryIsError = false,
) {
  const renders: HoldingsFreshness[] = [];
  function Probe({
    holdings,
    queryIsError,
  }: {
    holdings: WalletHoldings | undefined;
    queryIsError: boolean;
  }) {
    renders.push(useHoldingsFreshness(holdings, queryIsError));
    return null;
  }

  const utils = await render(<Probe holdings={initialHoldings} queryIsError={initialQueryIsError} />);
  return {
    renders,
    latest: () => renders[renders.length - 1]!,
    rerenderProbe: (holdings: WalletHoldings | undefined, queryIsError = false) =>
      utils.rerender(<Probe holdings={holdings} queryIsError={queryIsError} />),
    unmount: () => utils.unmount(),
  };
}

describe('useHoldingsFreshness', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('marks an already-expired cached snapshot stale on the very first paint without a macrotask flash', async () => {
    jest.useFakeTimers({ now: new Date(BASE_TIME + DEFAULT_HOLDINGS_MAX_AGE_MS + 15_000) });
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    const expiredHoldings = makeHoldings({
      fetchedAt: new Date(BASE_TIME).toISOString(),
      stale: false,
      refreshError: null,
    });

    const probe = await renderHookProbe(expiredHoldings, false);

    // Very first render must already evaluate as expired (no initial fresh frame).
    expect(probe.renders[0]).toEqual({
      isStale: true,
      isExpired: true,
      hasRefreshError: false,
      reason: 'expired',
      maxAgeMs: DEFAULT_HOLDINGS_MAX_AGE_MS,
      expiresAtMs: BASE_TIME + DEFAULT_HOLDINGS_MAX_AGE_MS,
    });
    // No expiry or 0ms fallback timeout scheduled by the hook when already expired on paint.
    const hookTimers = setTimeoutSpy.mock.calls.filter(([, delay]) => delay === 0 || delay === DEFAULT_HOLDINGS_MAX_AGE_MS);
    expect(hookTimers).toHaveLength(0);

    await probe.unmount();
  });

  it('flips a fresh snapshot to expired at exact maxAgeMs and clears the pending timer on unmount', async () => {
    jest.useFakeTimers({ now: new Date(BASE_TIME) });
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
    const freshHoldings = makeHoldings();

    const probe = await renderHookProbe(freshHoldings, false);
    expect(probe.renders[0]?.isStale).toBe(false);
    expect(probe.renders[0]?.isExpired).toBe(false);
    expect(
      setTimeoutSpy.mock.calls.filter(([, delay]) => delay === DEFAULT_HOLDINGS_MAX_AGE_MS),
    ).toHaveLength(1);

    await act(async () => {
      jest.advanceTimersByTime(DEFAULT_HOLDINGS_MAX_AGE_MS - 1);
    });
    expect(probe.latest().isStale).toBe(false);

    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(probe.latest().isStale).toBe(true);
    expect(probe.latest().isExpired).toBe(true);
    expect(probe.latest().reason).toBe('expired');

    // A newer fresh snapshot re-arms the expiry timer and clears it on unmount.
    const renewedHoldings = makeHoldings({
      fetchedAt: new Date(BASE_TIME + DEFAULT_HOLDINGS_MAX_AGE_MS).toISOString(),
    });
    await probe.rerenderProbe(renewedHoldings, false);
    expect(probe.latest().isStale).toBe(false);
    const expiryTimerIndex = setTimeoutSpy.mock.calls.findLastIndex(
      ([, delay]) => delay === DEFAULT_HOLDINGS_MAX_AGE_MS,
    );
    expect(expiryTimerIndex).toBeGreaterThanOrEqual(0);
    const armedTimerHandle = setTimeoutSpy.mock.results[expiryTimerIndex]?.value;

    clearTimeoutSpy.mockClear();
    await probe.unmount();
    expect(clearTimeoutSpy).toHaveBeenCalledWith(armedTimerHandle);
  });

  it('does not tear down or recreate the expiry timer when only queryIsError toggles', async () => {
    jest.useFakeTimers({ now: new Date(BASE_TIME) });
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
    const freshHoldings = makeHoldings();

    const probe = await renderHookProbe(freshHoldings, false);
    expect(probe.latest().isStale).toBe(false);
    const timersAfterMount = setTimeoutSpy.mock.calls.length;
    const clearsAfterMount = clearTimeoutSpy.mock.calls.length;

    await probe.rerenderProbe(freshHoldings, true);
    expect(probe.latest().isStale).toBe(true);
    expect(probe.latest().hasRefreshError).toBe(true);
    expect(probe.latest().reason).toBe('refresh_error');
    expect(setTimeoutSpy.mock.calls.length).toBe(timersAfterMount);
    expect(clearTimeoutSpy.mock.calls.length).toBe(clearsAfterMount);

    await probe.rerenderProbe(freshHoldings, false);
    expect(probe.latest().isStale).toBe(false);
    expect(setTimeoutSpy.mock.calls.length).toBe(timersAfterMount);
    expect(clearTimeoutSpy.mock.calls.length).toBe(clearsAfterMount);

    await probe.unmount();
  });
});
