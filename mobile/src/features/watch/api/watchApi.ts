import type {
  ActiveWatchChain,
  CreateWatchedWallet,
  DeleteWatchedWallet,
  UpdateWatchedWallet,
  WatchActivityFilter,
  WatchActivityList,
  WatchedWallet,
  WatchedWalletList,
  WatchRadarSignalList,
} from '@snk/contracts';
import { http } from '@/services/http';

export const watchApi = {
  listWallets: (chain: ActiveWatchChain) =>
    http.get<WatchedWalletList>('/watch/wallets', { params: { chain } }),
  createWallet: (input: CreateWatchedWallet) =>
    http.post<WatchedWallet>('/watch/wallets', input),
  updateWallet: (id: string, input: UpdateWatchedWallet) =>
    http.patch<WatchedWallet>(`/watch/wallets/${encodeURIComponent(id)}`, input),
  deleteWallet: (id: string) =>
    http.delete<DeleteWatchedWallet>(`/watch/wallets/${encodeURIComponent(id)}`),
  listActivity: (
    chain: ActiveWatchChain,
    direction: WatchActivityFilter = 'ALL',
    cursor?: string,
    date?: string | null,
  ) => {
    const params: Record<string, string> = { chain, direction };
    if (cursor) params.cursor = cursor;
    if (date) params.date = date;
    return http.get<WatchActivityList>('/watch/activity', { params });
  },
  listWalletActivity: (
    walletId: string,
    direction: WatchActivityFilter = 'ALL',
    cursor?: string,
    date?: string | null,
  ) => {
    const params: Record<string, string> = { direction };
    if (cursor) params.cursor = cursor;
    if (date) params.date = date;
    return http.get<WatchActivityList>(`/watch/wallets/${encodeURIComponent(walletId)}/activity`, {
      params,
    });
  },
  listRadar: (chain: ActiveWatchChain, windowMinutes = 60, minWallets = 2) =>
    http.get<WatchRadarSignalList>('/watch/radar', {
      params: { chain, windowMinutes, minWallets },
    }),
};
