import type {
  CandidateOutbox,
  ExecutorSession,
  ExecutorUpdateInput,
  SniperBoard,
  SniperControls,
  SniperTarget,
} from '@snk/contracts';
import { http } from '@/services/http';

export const sniperApi = {
  board: () => http.get<SniperBoard>('/sniper/board'),
  saveControls: (controls: SniperControls) => http.patch<SniperBoard>('/sniper/controls', controls),
  addTarget: (contractAddress: string) =>
    http.post<SniperTarget>('/sniper/targets', { contractAddress }),
  armTarget: (id: string) =>
    http.post<SniperTarget>(`/sniper/targets/${encodeURIComponent(id)}/arm`, {}),
  disarmTarget: (id: string) =>
    http.post<SniperTarget>(`/sniper/targets/${encodeURIComponent(id)}/disarm`, {}),
  sessions: () => http.get<ExecutorSession[]>('/delegation/sessions'),
  updateExecutor: (id: string, input: ExecutorUpdateInput) =>
    http.patch<ExecutorSession>(`/delegation/executors/${encodeURIComponent(id)}`, input),
  outbox: () => http.get<CandidateOutbox[]>('/delegation/outbox'),
};
