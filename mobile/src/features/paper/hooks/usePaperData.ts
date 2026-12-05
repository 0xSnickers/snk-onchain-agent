import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MarketChain } from '@snk/contracts';
import { paperApi, type PaperConfigPatch } from '../api/paperApi';

export const paperKeys = {
  all: ['paper'] as const,
  dashboard: (chain: MarketChain) => ['paper', 'dashboard', chain] as const,
  analytics: (chain: MarketChain, days: number) => ['paper', 'analytics', chain, days] as const,
  timeline: (positionId: string) => ['paper', 'timeline', positionId] as const,
};

export function usePaperDashboardQuery(chain: MarketChain) {
  return useQuery({
    queryKey: paperKeys.dashboard(chain),
    queryFn: () => paperApi.getDashboard(chain),
    staleTime: 15_000,
    refetchInterval: 45_000,
  });
}

export function usePaperAnalyticsQuery(chain: MarketChain, days: number, enabled: boolean) {
  return useQuery({
    queryKey: paperKeys.analytics(chain, days),
    queryFn: () => paperApi.getAnalytics(chain, days),
    enabled,
    staleTime: 20_000,
  });
}

export function usePaperTimelineQuery(positionId: string | null) {
  return useQuery({
    queryKey: paperKeys.timeline(positionId ?? ''),
    queryFn: () => paperApi.getPositionTimeline(positionId!),
    enabled: Boolean(positionId),
    staleTime: 10_000,
  });
}

export function usePaperUpdateConfigMutation(chain: MarketChain) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Omit<PaperConfigPatch, 'chain'>) =>
      paperApi.updateConfig({ chain, ...patch }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: paperKeys.dashboard(chain) });
    },
  });
}

export function usePaperEvaluateMutation(chain: MarketChain) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => paperApi.evaluate(chain),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['paper'] });
    },
  });
}

export function usePaperClosePositionMutation(chain: MarketChain) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (positionId: string) => paperApi.closePosition(positionId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['paper'] });
    },
  });
}

export function usePaperResetMutation(chain: MarketChain) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (initialBalanceUsd?: number) => paperApi.resetPortfolio(chain, initialBalanceUsd),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['paper'] });
    },
  });
}
