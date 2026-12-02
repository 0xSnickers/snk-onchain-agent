import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MarketChain } from '@snk/contracts';
import type { AppApiError } from '@/core/http/apiError';
import { walletApi } from '../api/walletApi';
import { shouldPollWalletStatus } from '../utils/bawConnect';

/** 对齐后端原生余额缓存（3 分钟），避免切回前台或短周期内重复打链。 */
export const WALLET_HOLDINGS_STALE_TIME_MS = 180_000;
/** 足够长的缓存保留时间（30 分钟），确保后续 refetch 失败时仍保留上次成功快照。 */
export const WALLET_HOLDINGS_GC_TIME_MS = 30 * 60_000;
/** 对齐后端 Chainlink BNB/USD 进程内缓存（45 秒），避免短周期重复打公开官方价接口。 */
export const NATIVE_PRICES_STALE_TIME_MS = 45_000;

export function shouldRetryWalletHoldings(failureCount: number, error: unknown): boolean {
  const status = (error as AppApiError | undefined)?.status;
  if (status !== undefined && status >= 400 && status < 500) return false;
  return failureCount < 2;
}

export function shouldRetryNativePrices(failureCount: number, error: unknown): boolean {
  const status = (error as AppApiError | undefined)?.status;
  if (status !== undefined && status >= 400 && status < 500) return false;
  return failureCount < 1;
}

export function walletHoldingsRetryDelay(attemptIndex: number): number {
  return Math.min(500 * 2 ** attemptIndex, 2_000);
}

export const walletKeys = {
  all: ['wallet'] as const,
  health: () => [...walletKeys.all, 'health'] as const,
  status: () => [...walletKeys.all, 'status'] as const,
  config: () => [...walletKeys.all, 'agent-config'] as const,
  identity: (walletScope?: string) =>
    [...walletKeys.all, 'identity', walletScope ?? 'default'] as const,
  holdings: (chain?: MarketChain, scope?: string) =>
    [...walletKeys.all, 'holdings', chain ?? 'default', scope ?? 'connected'] as const,
  nativePrices: () => ['market', 'native-prices'] as const,
};

export function useHealthQuery() {
  return useQuery({
    queryKey: walletKeys.health(),
    queryFn: () => walletApi.health(),
    staleTime: 15_000,
    retry: false,
  });
}

export function useWalletStatusQuery(options?: { poll?: boolean; pollIntervalMs?: number }) {
  const poll = options?.poll ?? false;
  const pollIntervalMs = options?.pollIntervalMs ?? 2_500;
  return useQuery({
    queryKey: walletKeys.status(),
    queryFn: () => walletApi.status(),
    staleTime: poll ? 0 : 15_000,
    retry: false,
    refetchInterval: poll
      ? (query) => (shouldPollWalletStatus(query.state.data) ? pollIntervalMs : false)
      : false,
  });
}

export function useWalletIdentityQuery(walletScope?: string) {
  return useQuery({
    queryKey: walletKeys.identity(walletScope),
    queryFn: () => walletApi.identity(walletScope),
    staleTime: 10_000,
    retry: false,
  });
}

export function useWalletHoldingsQuery(
  enabled = true,
  options?: { chain?: MarketChain; scope?: string },
) {
  const queryClient = useQueryClient();
  const defaultQueries = queryClient.getDefaultOptions().queries;
  const gcTime =
    typeof defaultQueries?.gcTime === 'number'
      ? Math.max(WALLET_HOLDINGS_GC_TIME_MS, defaultQueries.gcTime)
      : WALLET_HOLDINGS_GC_TIME_MS;

  return useQuery({
    queryKey: walletKeys.holdings(options?.chain, options?.scope),
    enabled,
    queryFn: () => walletApi.holdings(options?.chain),
    staleTime: WALLET_HOLDINGS_STALE_TIME_MS,
    gcTime,
    refetchOnWindowFocus: false,
    retry: defaultQueries?.retry === false ? false : shouldRetryWalletHoldings,
    retryDelay: walletHoldingsRetryDelay,
  });
}

export function useMarketNativePricesQuery(enabled = true) {
  const queryClient = useQueryClient();
  const defaultQueries = queryClient.getDefaultOptions().queries;
  return useQuery({
    queryKey: walletKeys.nativePrices(),
    enabled,
    queryFn: () => walletApi.nativePrices(),
    staleTime: NATIVE_PRICES_STALE_TIME_MS,
    refetchOnWindowFocus: false,
    retry: defaultQueries?.retry === false ? false : shouldRetryNativePrices,
    retryDelay: walletHoldingsRetryDelay,
  });
}

export function useAgentConfigQuery() {
  return useQuery({
    queryKey: walletKeys.config(),
    queryFn: () => walletApi.agentConfig(),
    staleTime: 30_000,
    retry: false,
  });
}

export function useWalletSigninMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => walletApi.signin(),
    onSuccess: (data) => {
      queryClient.setQueryData(walletKeys.status(), data);
      void queryClient.invalidateQueries({ queryKey: walletKeys.status() });
    },
  });
}

export function useWalletSignoutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => walletApi.signout(),
    onSuccess: (data) => {
      queryClient.setQueryData(walletKeys.status(), data);
      void queryClient.invalidateQueries({ queryKey: walletKeys.status() });
      queryClient.removeQueries({ queryKey: [...walletKeys.all, 'holdings'] });
    },
  });
}
