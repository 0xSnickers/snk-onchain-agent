import type { ActivityPage, AgentNotification, RunPage } from '@snk/contracts';
import { http, WALLET_READ_TIMEOUT_MS } from '@/services/http';

export type ActivityTypeFilter = 'ALL' | 'TRADE' | 'MINT' | 'TRANSFER' | 'CONTRACT';

export const activityApi = {
  listActivity: (type: ActivityTypeFilter, walletScope?: string, cursor?: string) =>
    http.get<ActivityPage>('/wallet/activity', {
      params: {
        type,
        ...(walletScope ? { walletScope } : {}),
        ...(cursor ? { cursor } : {}),
      },
      timeout: WALLET_READ_TIMEOUT_MS,
    }),
  listRuns: (walletScope?: string, cursor?: string) =>
    http.get<RunPage>('/agent/runs', {
      params: {
        ...(walletScope ? { walletScope } : {}),
        ...(cursor ? { cursor } : {}),
      },
      timeout: WALLET_READ_TIMEOUT_MS,
    }),
  listNotifications: (walletScope?: string) =>
    http.get<AgentNotification[]>('/agent/notifications', {
      params: walletScope ? { walletScope } : undefined,
      timeout: WALLET_READ_TIMEOUT_MS,
    }),
  triggerScan: () =>
    http.post<{ id: string; status: string; failures?: number }>('/agent/scan', {}),
};
