import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  ActiveWatchChain,
  CreateWatchedWallet,
  UpdateWatchedWallet,
  WatchActivityFilter,
} from '@snk/contracts';
import { watchApi } from '../api/watchApi';

export const watchKeys = {
  all: ['watch'] as const,
  list: (chain: ActiveWatchChain) => ['watch', 'wallets', chain] as const,
  activityChain: (chain: ActiveWatchChain) => ['watch', 'activity', chain] as const,
  radarChain: (chain: ActiveWatchChain) => ['watch', 'radar', chain] as const,
  radar: (chain: ActiveWatchChain, windowMinutes: number, minWallets: number) =>
    ['watch', 'radar', chain, windowMinutes, minWallets] as const,
  activity: (
    chain: ActiveWatchChain,
    direction: WatchActivityFilter,
    walletId: string | null = null,
    date: string | null = null,
  ) => ['watch', 'activity', chain, walletId ?? 'all', direction, date ?? 'all'] as const,
};

export function useWatchRadarQuery(
  chain: ActiveWatchChain,
  windowMinutes = 60,
  minWallets = 2,
) {
  return useQuery({
    queryKey: watchKeys.radar(chain, windowMinutes, minWallets),
    queryFn: () => watchApi.listRadar(chain, windowMinutes, minWallets),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    retry: false,
  });
}

export function useWatchedWalletsQuery(chain: ActiveWatchChain) {
  return useQuery({
    queryKey: watchKeys.list(chain),
    queryFn: () => watchApi.listWallets(chain),
    staleTime: 15_000,
  });
}

export function useWatchActivityQuery(
  chain: ActiveWatchChain,
  direction: WatchActivityFilter,
  walletId: string | null = null,
  date: string | null = null,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: watchKeys.activity(chain, direction, walletId, date),
    initialPageParam: undefined as string | undefined,
    enabled,
    queryFn: ({ pageParam }) =>
      walletId
        ? watchApi.listWalletActivity(walletId, direction, pageParam, date)
        : watchApi.listActivity(chain, direction, pageParam, date),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 30_000,
    retry: false,
    refetchInterval: (query) => {
      if (process.env.NODE_ENV === 'test') return false;
      const latestState = query.state.data?.pages?.[0]?.state;
      return latestState === 'COLLECTING' ? 4_000 : false;
    },
  });
}

export function useCreateWatchedWalletMutation(chain: ActiveWatchChain) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateWatchedWallet) => watchApi.createWallet(input),
    onSuccess: (created) => {
      const targetChain: ActiveWatchChain = created.chain === 'solana' ? 'solana' : 'bsc';
      void queryClient.invalidateQueries({ queryKey: watchKeys.list(targetChain) });
      void queryClient.invalidateQueries({ queryKey: watchKeys.activityChain(targetChain) });
      void queryClient.invalidateQueries({ queryKey: watchKeys.radarChain(targetChain) });
      if (targetChain !== chain) {
        void queryClient.invalidateQueries({ queryKey: watchKeys.list(chain) });
        void queryClient.invalidateQueries({ queryKey: watchKeys.activityChain(chain) });
        void queryClient.invalidateQueries({ queryKey: watchKeys.radarChain(chain) });
      }
    },
  });
}

export function useUpdateWatchedWalletMutation(chain: ActiveWatchChain) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateWatchedWallet }) =>
      watchApi.updateWallet(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: watchKeys.list(chain) });
      void queryClient.invalidateQueries({ queryKey: watchKeys.activityChain(chain) });
    },
  });
}

export function useDeleteWatchedWalletMutation(chain: ActiveWatchChain) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => watchApi.deleteWallet(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: watchKeys.list(chain) });
      void queryClient.invalidateQueries({ queryKey: watchKeys.activityChain(chain) });
    },
  });
}
