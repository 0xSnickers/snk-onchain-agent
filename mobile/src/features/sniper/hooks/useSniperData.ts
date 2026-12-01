import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ExecutorUpdateInput, SniperControls } from '@snk/contracts';
import { sniperApi } from '../api/sniperApi';

export const sniperKeys = {
  all: ['sniper-delegation'] as const,
  board: () => [...sniperKeys.all, 'board'] as const,
  sessions: () => [...sniperKeys.all, 'sessions'] as const,
  outbox: () => [...sniperKeys.all, 'outbox'] as const,
};

export function useSniperBoardQuery(enabled = true) {
  return useQuery({
    queryKey: sniperKeys.board(),
    queryFn: () => sniperApi.board(),
    enabled,
    staleTime: 25_000,
    retry: false,
  });
}

export function useDelegationSessionsQuery(enabled = true) {
  return useQuery({
    queryKey: sniperKeys.sessions(),
    queryFn: () => sniperApi.sessions(),
    enabled,
    staleTime: 15_000,
    retry: false,
  });
}

export function useDelegationOutboxQuery(enabled = true) {
  return useQuery({
    queryKey: sniperKeys.outbox(),
    queryFn: () => sniperApi.outbox(),
    enabled,
    staleTime: 15_000,
    retry: false,
  });
}

export function useSaveSniperControlsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (controls: SniperControls) => sniperApi.saveControls(controls),
    onSuccess: (board) => {
      queryClient.setQueryData(sniperKeys.board(), board);
    },
  });
}

export function useAddSniperTargetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (contractAddress: string) => sniperApi.addTarget(contractAddress),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sniperKeys.board() });
    },
  });
}

export function useToggleSniperArmMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, arm }: { id: string; arm: boolean }) =>
      arm ? sniperApi.armTarget(id) : sniperApi.disarmTarget(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sniperKeys.board() });
    },
  });
}

export function useUpdateExecutorMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ExecutorUpdateInput }) =>
      sniperApi.updateExecutor(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sniperKeys.sessions() });
    },
  });
}
