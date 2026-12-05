import type {
  MarketChain,
  PaperAnalyticsResponse,
  PaperDashboardResponse,
  PaperEvaluateResponse,
  PaperPositionTimelineResponse,
  PaperStrategyMode,
} from '@snk/contracts';
import { http } from '@/services/http';

export interface PaperConfigPatch {
  chain: MarketChain;
  enabled?: boolean;
  strategyMode?: PaperStrategyMode;
  maxPositionUsd?: number;
  maxOpenPositions?: number;
  takeProfitPct?: number;
  trailingStopPct?: number;
  stopLossPct?: number;
  dailyLossLimitPct?: number;
  minRadarWallets?: number;
  maxHoldHours?: number;
}

export const paperApi = {
  getDashboard: (chain: MarketChain) =>
    http.get<PaperDashboardResponse>('/paper/dashboard', { params: { chain } }),

  getAnalytics: (chain: MarketChain, days = 7) =>
    http.get<PaperAnalyticsResponse>('/paper/analytics', { params: { chain, days } }),

  getPositionTimeline: (positionId: string) =>
    http.get<PaperPositionTimelineResponse>(
      `/paper/positions/${encodeURIComponent(positionId)}/timeline`,
    ),

  updateConfig: (patch: PaperConfigPatch) =>
    http.patch<PaperDashboardResponse>('/paper/config', patch),

  evaluate: (chain: MarketChain) =>
    http.post<PaperEvaluateResponse>('/paper/evaluate', { chain }, { timeout: 30_000 }),

  closePosition: (positionId: string) =>
    http.post<PaperDashboardResponse>(
      `/paper/positions/${encodeURIComponent(positionId)}/close`,
      {},
    ),

  resetPortfolio: (chain: MarketChain, initialBalanceUsd?: number) =>
    http.post<PaperDashboardResponse>('/paper/reset', { chain, initialBalanceUsd }),
};
