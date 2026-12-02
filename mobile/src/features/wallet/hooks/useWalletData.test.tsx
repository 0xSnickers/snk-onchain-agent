import { Pressable, Text } from 'react-native';
import { focusManager, QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { MarketNativePrices, WalletHoldings } from '@snk/contracts';
import { AppApiError } from '@/core/http/apiError';
import { http, WALLET_READ_TIMEOUT_MS } from '@/services/http';
import { createQueryClient } from '@/services/queryClient';
import { walletApi } from '../api/walletApi';
import {
  NATIVE_PRICES_STALE_TIME_MS,
  shouldRetryNativePrices,
  shouldRetryWalletHoldings,
  useMarketNativePricesQuery,
  useWalletHoldingsQuery,
  useWalletSignoutMutation,
  WALLET_HOLDINGS_GC_TIME_MS,
  WALLET_HOLDINGS_STALE_TIME_MS,
  walletHoldingsRetryDelay,
  walletKeys,
} from './useWalletData';

const BSC_ADDR = '0x1111111111111111111111111111111111111111';
const BSC_SCOPE = `EVM:${BSC_ADDR}`;

const SAMPLE_HOLDINGS: WalletHoldings = {
  address: BSC_ADDR,
  scope: BSC_SCOPE,
  chainId: '56',
  source: 'BSC_RPC',
  addressSource: 'WALLET_STATUS_ADDRESSES',
  fetchedAt: '2026-11-28T00:00:00Z',
  bnbPriceUsd: '554.86',
  solPriceUsd: '71.66',
  holdersSnapshot: null,
  failures: [],
  assets: [
    {
      kind: 'NATIVE',
      symbol: 'BNB',
      name: 'BNB',
      contractAddress: null,
      balance: '1.25',
      decimals: 18,
      valueUsd: '693.575',
      holders: null,
      holdersConfidence: null,
    },
  ],
};

function HoldingsProbe({ enabled = true }: { enabled?: boolean }) {
  const query = useWalletHoldingsQuery(enabled, { chain: 'bsc', scope: BSC_SCOPE });
  return (
    <Text testID="probe-status">
      {`${query.status}|${query.data?.assets[0]?.balance ?? 'none'}|${query.isError ? 'err' : 'ok'}`}
    </Text>
  );
}

describe('useWalletHoldingsQuery resilience options', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    jest.restoreAllMocks();
    queryClient = createQueryClient();
  });

  afterEach(() => {
    queryClient.clear();
    focusManager.setFocused(undefined);
  });

  it('aligns staleTime to 3 minutes, keeps long gcTime, and uses short bounded exponential backoff', () => {
    expect(WALLET_HOLDINGS_STALE_TIME_MS).toBe(180_000);
    expect(WALLET_HOLDINGS_GC_TIME_MS).toBeGreaterThanOrEqual(30 * 60_000);
    expect(walletHoldingsRetryDelay(0)).toBe(500);
    expect(walletHoldingsRetryDelay(1)).toBe(1_000);
    expect(walletHoldingsRetryDelay(2)).toBe(2_000);
    expect(walletHoldingsRetryDelay(5)).toBe(2_000);

    expect(
      shouldRetryWalletHoldings(0, new AppApiError('rpc failed', { code: 'TOKEN_RPC_ERROR', status: 502 })),
    ).toBe(true);
    expect(
      shouldRetryWalletHoldings(1, new AppApiError('rpc failed', { code: 'TOKEN_RPC_ERROR', status: 502 })),
    ).toBe(true);
    expect(
      shouldRetryWalletHoldings(2, new AppApiError('rpc failed', { code: 'TOKEN_RPC_ERROR', status: 502 })),
    ).toBe(false);
    expect(shouldRetryWalletHoldings(0, new AppApiError('timeout', { code: 'ECONNABORTED' }))).toBe(true);
    expect(
      shouldRetryWalletHoldings(0, new AppApiError('not connected', { code: 'WALLET_NOT_CONNECTED', status: 400 })),
    ).toBe(false);
    expect(
      shouldRetryWalletHoldings(0, new AppApiError('unauthorized', { status: 401 })),
    ).toBe(false);
  });

  it('configures 3-minute staleTime and does not refetch on window focus while fresh or after focus bounce', async () => {
    const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockResolvedValue(SAMPLE_HOLDINGS);

    const screen = await render(
      <QueryClientProvider client={queryClient}>
        <HoldingsProbe />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('probe-status').props.children).toBe('success|1.25|ok'));
    expect(holdingsSpy).toHaveBeenCalledTimes(1);

    const query = queryClient.getQueryCache().find({
      queryKey: walletKeys.holdings('bsc', BSC_SCOPE),
    });
    const observerOptions = query?.observers[0]?.options;
    expect(observerOptions?.staleTime).toBe(180_000);
    expect(query?.options.gcTime).toBe(WALLET_HOLDINGS_GC_TIME_MS);
    expect(observerOptions?.refetchOnWindowFocus).toBe(false);

    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    expect(holdingsSpy).toHaveBeenCalledTimes(1);

    // Even when invalidated/stale, window focus alone does not trigger a refetch for holdings.
    await act(async () => {
      queryClient.invalidateQueries({
        queryKey: walletKeys.holdings('bsc', BSC_SCOPE),
        refetchType: 'none',
      });
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    expect(holdingsSpy).toHaveBeenCalledTimes(1);
    screen.unmount();
  });

  it('retries transient 502 TOKEN_RPC_ERROR automatically and preserves last-good data if a later refetch fails', async () => {
    const holdingsSpy = jest
      .spyOn(walletApi, 'holdings')
      .mockRejectedValueOnce(
        new AppApiError('Chain RPC read failed or timed out', {
          code: 'TOKEN_RPC_ERROR',
          status: 502,
        }),
      )
      .mockResolvedValueOnce(SAMPLE_HOLDINGS)
      .mockRejectedValue(
        new AppApiError('Chain RPC read failed or timed out', {
          code: 'TOKEN_RPC_ERROR',
          status: 502,
        }),
      );

    const screen = await render(
      <QueryClientProvider client={queryClient}>
        <HoldingsProbe />
      </QueryClientProvider>,
    );

    await waitFor(
      () => expect(screen.getByTestId('probe-status').props.children).toBe('success|1.25|ok'),
      { timeout: 4_000 },
    );
    expect(holdingsSpy).toHaveBeenCalledTimes(2);

    const key = walletKeys.holdings('bsc', BSC_SCOPE);
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: key });
    });

    await waitFor(
      () => expect(screen.getByTestId('probe-status').props.children).toBe('error|1.25|err'),
      { timeout: 6_000 },
    );
    // Initial attempt (1) + 1 retry that succeeded (2) + refetch attempt (3) + 2 retries (4, 5).
    expect(holdingsSpy).toHaveBeenCalledTimes(5);
    expect(queryClient.getQueryData<WalletHoldings>(key)?.assets[0]?.balance).toBe('1.25');
    screen.unmount();
  });

  it('does not retry 4xx errors on holdings', async () => {
    const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockRejectedValue(
      new AppApiError('Wallet not connected', { code: 'WALLET_NOT_CONNECTED', status: 400 }),
    );

    const screen = await render(
      <QueryClientProvider client={queryClient}>
        <HoldingsProbe />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('probe-status').props.children).toBe('error|none|err'));
    expect(holdingsSpy).toHaveBeenCalledTimes(1);
    screen.unmount();
  });

  it('clears cached holdings queries on signout so disconnected state never retains old wallet balances', async () => {
    jest.spyOn(walletApi, 'signout').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    const key = walletKeys.holdings('bsc', BSC_SCOPE);
    queryClient.setQueryData(key, SAMPLE_HOLDINGS);

    function SignoutProbe() {
      const mutation = useWalletSignoutMutation();
      return (
        <Pressable
          testID="signout-btn"
          accessibilityRole="button"
          onPress={() => void mutation.mutateAsync()}
        />
      );
    }

    const screen = await render(
      <QueryClientProvider client={queryClient}>
        <SignoutProbe />
      </QueryClientProvider>,
    );

    expect(queryClient.getQueryData(key)).toEqual(SAMPLE_HOLDINGS);
    await fireEvent.press(screen.getByTestId('signout-btn'));
    await waitFor(() => expect(queryClient.getQueryData(key)).toBeUndefined());
    screen.unmount();
  });
});

const SAMPLE_NATIVE_PRICES: MarketNativePrices = {
  source: 'CHAINLINK',
  quoteChain: 'bsc',
  bnbPriceUsd: '612.34',
  solPriceUsd: '145.67',
  fetchedAt: '2026-12-02T00:00:00.000Z',
};

function NativePricesProbe({ enabled = true }: { enabled?: boolean }) {
  const query = useMarketNativePricesQuery(enabled);
  return (
    <Text testID="native-prices-probe">
      {`${query.status}|${query.data?.bnbPriceUsd ?? 'null'}|${query.data?.solPriceUsd ?? 'null'}|${query.isError ? 'err' : 'ok'}`}
    </Text>
  );
}

describe('useMarketNativePricesQuery', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    jest.restoreAllMocks();
    queryClient = createQueryClient();
  });

  afterEach(() => {
    queryClient.clear();
  });

  it('calls GET /market/native-prices via shared http client and keeps public cache across wallet signout', async () => {
    const getSpy = jest.spyOn(http, 'get').mockResolvedValue(SAMPLE_NATIVE_PRICES);
    jest.spyOn(walletApi, 'signout').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    const holdingsKey = walletKeys.holdings('bsc', BSC_SCOPE);
    queryClient.setQueryData(holdingsKey, SAMPLE_HOLDINGS);

    function SignoutWithPricesProbe() {
      const prices = useMarketNativePricesQuery(true);
      const signout = useWalletSignoutMutation();
      return (
        <>
          <Text testID="native-prices-probe">
            {`${prices.status}|${prices.data?.bnbPriceUsd ?? 'null'}|${prices.data?.solPriceUsd ?? 'null'}`}
          </Text>
          <Pressable
            testID="signout-btn"
            accessibilityRole="button"
            onPress={() => void signout.mutateAsync()}
          />
        </>
      );
    }

    const screen = await render(
      <QueryClientProvider client={queryClient}>
        <SignoutWithPricesProbe />
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId('native-prices-probe').props.children).toBe('success|612.34|145.67'),
    );
    expect(getSpy).toHaveBeenCalledWith(
      '/market/native-prices',
      expect.objectContaining({ timeout: WALLET_READ_TIMEOUT_MS }),
    );
    const query = queryClient.getQueryCache().find({ queryKey: walletKeys.nativePrices() });
    expect(query?.observers[0]?.options?.staleTime).toBe(NATIVE_PRICES_STALE_TIME_MS);
    expect(query?.observers[0]?.options?.refetchOnWindowFocus).toBe(false);

    await fireEvent.press(screen.getByTestId('signout-btn'));
    await waitFor(() => expect(queryClient.getQueryData(holdingsKey)).toBeUndefined());
    expect(queryClient.getQueryData(walletKeys.nativePrices())).toEqual(SAMPLE_NATIVE_PRICES);
    await screen.unmount();
  });

  it('does not retry 409 TOKEN_RPC_UNSET on public native prices', async () => {
    expect(
      shouldRetryNativePrices(
        0,
        new AppApiError('Configure this chain RPC on the local server', {
          code: 'TOKEN_RPC_UNSET',
          status: 409,
        }),
      ),
    ).toBe(false);

    const rpcUnsetSpy = jest.spyOn(walletApi, 'nativePrices').mockRejectedValue(
      new AppApiError('Configure this chain RPC on the local server', {
        code: 'TOKEN_RPC_UNSET',
        status: 409,
      }),
    );

    const errScreen = await render(
      <QueryClientProvider client={queryClient}>
        <NativePricesProbe />
      </QueryClientProvider>,
    );
    await waitFor(() =>
      expect(errScreen.getByTestId('native-prices-probe').props.children).toBe('error|null|null|err'),
    );
    expect(rpcUnsetSpy).toHaveBeenCalledTimes(1);
    await errScreen.unmount();
  });

  it('retries transient 502 NATIVE_PRICES_UNAVAILABLE once and exposes partial null response', async () => {
    expect(
      shouldRetryNativePrices(
        0,
        new AppApiError('Official native USD prices are unavailable', {
          code: 'NATIVE_PRICES_UNAVAILABLE',
          status: 502,
        }),
      ),
    ).toBe(true);
    expect(
      shouldRetryNativePrices(
        1,
        new AppApiError('Official native USD prices are unavailable', {
          code: 'NATIVE_PRICES_UNAVAILABLE',
          status: 502,
        }),
      ),
    ).toBe(false);

    const retrySpy = jest
      .spyOn(walletApi, 'nativePrices')
      .mockRejectedValueOnce(
        new AppApiError('Official native USD prices are unavailable', {
          code: 'NATIVE_PRICES_UNAVAILABLE',
          status: 502,
        }),
      )
      .mockResolvedValueOnce({ ...SAMPLE_NATIVE_PRICES, solPriceUsd: null });

    const okScreen = await render(
      <QueryClientProvider client={queryClient}>
        <NativePricesProbe />
      </QueryClientProvider>,
    );
    await waitFor(
      () =>
        expect(okScreen.getByTestId('native-prices-probe').props.children).toBe(
          'success|612.34|null|ok',
        ),
      { timeout: 4_000 },
    );
    expect(retrySpy).toHaveBeenCalledTimes(2);
    await okScreen.unmount();
  });
});
