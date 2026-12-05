import type {
  MarketChain,
  ScannerBoardResponse,
  ScannerScanTriggerResponse,
  ScannerShadowReportResponse,
  ScannerSignalDetailResponse,
} from '@snk/contracts';
import { http } from '@/services/http';

export type ScannerStateFilter =
  | 'ALL'
  | 'ACTIVE'
  | 'PLATINUM'
  | 'SILVER'
  | 'CANDIDATE'
  | 'WARMING_UP'
  | 'COOLING'
  | 'INVALIDATED'
  | 'BLOCKED';

export type ScannerStageFilter =
  | 'ALL'
  | 'LAUNCHPAD_PRE'
  | 'MIGRATED_FRESH'
  | 'SECONDARY_ACTIVE';

export const scannerApi = {
  getBoard: (
    chain: MarketChain,
    state: ScannerStateFilter = 'ALL',
    stage: ScannerStageFilter = 'ALL',
  ) =>
    http.get<ScannerBoardResponse>('/scanner/board', {
      params: { chain, state, stage },
    }),

  triggerScan: (chain: MarketChain) =>
    http.post<ScannerScanTriggerResponse>('/scanner/scan', { chain }, { timeout: 30_000 }),

  getSignalDetail: (id: string) =>
    http.get<ScannerSignalDetailResponse>(`/scanner/signals/${encodeURIComponent(id)}`),

  markAlertRead: (id: string) =>
    http.post<{ read: boolean }>(`/scanner/alerts/${encodeURIComponent(id)}/read`, {}),

  markAllAlertsRead: (chain: MarketChain) =>
    http.post<{ updated: number }>('/scanner/alerts/read-all', { chain }),

  getShadowReport: (chain: MarketChain, days = 7) =>
    http.get<ScannerShadowReportResponse>('/scanner/shadow-report', {
      params: { chain, days },
    }),
};
