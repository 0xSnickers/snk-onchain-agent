import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { activityApi, type ActivityTypeFilter } from '../api/activityApi';

export const activityKeys = {
  all: ['activity-domain'] as const,
  ledger: (walletScope: string | undefined, type: ActivityTypeFilter) =>
    [...activityKeys.all, 'ledger', walletScope ?? 'default', type] as const,
  runs: (walletScope: string | undefined) =>
    [...activityKeys.all, 'runs', walletScope ?? 'default'] as const,
  notifications: (walletScope: string | undefined) =>
    [...activityKeys.all, 'notifications', walletScope ?? 'default'] as const,
};

export function useWalletActivityQuery(
  type: ActivityTypeFilter,
  walletScope?: string,
  enabled = true,
) {
  return useQuery({
    queryKey: activityKeys.ledger(walletScope, type),
    queryFn: () => activityApi.listActivity(type, walletScope),
    enabled,
    staleTime: 20_000,
    retry: false,
  });
}

export function useAgentRunsQuery(walletScope?: string, enabled = true) {
  return useQuery({
    queryKey: activityKeys.runs(walletScope),
    queryFn: () => activityApi.listRuns(walletScope),
    enabled,
    staleTime: 20_000,
    retry: false,
  });
}

export function useTriggerScanMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => activityApi.triggerScan(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: activityKeys.all });
    },
  });
}
