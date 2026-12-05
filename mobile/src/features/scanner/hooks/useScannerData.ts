import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MarketChain } from '@snk/contracts';
import {
  scannerApi,
  type ScannerStageFilter,
  type ScannerStateFilter,
} from '../api/scannerApi';

export const scannerKeys = {
  all: ['scanner'] as const,
  board: (chain: MarketChain, state: ScannerStateFilter, stage: ScannerStageFilter) =>
    ['scanner', 'board', chain, state, stage] as const,
  detail: (id: string) => ['scanner', 'detail', id] as const,
  shadowReport: (chain: MarketChain, days: number) =>
    ['scanner', 'shadow-report', chain, days] as const,
};

export function useScannerBoardQuery(
  chain: MarketChain,
  state: ScannerStateFilter,
  stage: ScannerStageFilter,
) {
  return useQuery({
    queryKey: scannerKeys.board(chain, state, stage),
    queryFn: () => scannerApi.getBoard(chain, state, stage),
    staleTime: 20_000,
    refetchInterval: 45_000,
  });
}

export function useTriggerScanMutation(chain: MarketChain) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => scannerApi.triggerScan(chain),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['scanner', 'board', chain] });
    },
  });
}

export function useScannerSignalDetailQuery(signalId: string | null) {
  return useQuery({
    queryKey: scannerKeys.detail(signalId ?? ''),
    queryFn: () => scannerApi.getSignalDetail(signalId!),
    enabled: Boolean(signalId),
    staleTime: 15_000,
  });
}

export function useMarkAlertReadMutation(chain: MarketChain) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (alertId: string) => scannerApi.markAlertRead(alertId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['scanner', 'board', chain] });
    },
  });
}

export function useMarkAllAlertsReadMutation(chain: MarketChain) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => scannerApi.markAllAlertsRead(chain),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['scanner', 'board', chain] });
    },
  });
}

export function useScannerShadowReportQuery(
  chain: MarketChain,
  enabled: boolean,
  days = 7,
) {
  return useQuery({
    queryKey: scannerKeys.shadowReport(chain, days),
    queryFn: () => scannerApi.getShadowReport(chain, days),
    enabled,
    staleTime: 30_000,
  });
}
