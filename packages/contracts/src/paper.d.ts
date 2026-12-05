export type PaperChain = 'bsc' | 'solana';

export type PaperStrategyMode = 'FUSION' | 'SCANNER_ONLY' | 'RADAR_FIRST';

export type PaperEntrySource = 'FUSION' | 'SCANNER' | 'RADAR';

export type PaperPositionStatus = 'OPEN' | 'CLOSED';

export type PaperTradeSide = 'BUY' | 'SELL';

export type PaperExitReason =
  | 'STOP_LOSS'
  | 'SCANNER_INVALIDATED'
  | 'SMART_MONEY_EXIT'
  | 'TAKE_PROFIT_PARTIAL'
  | 'TRAILING_STOP'
  | 'TIME_STOP'
  | 'MANUAL_CLOSE';

export interface PaperStrategyConfig {
  maxPositionUsd: number;
  maxPositionPct: number;
  maxOpenPositions: number;
  dailyLossLimitPct: number;
  reentryCooldownMin: number;
  radarWindowMin: number;
  minRadarWallets: number;
  fusionBoostMultiplier: number;
  takeProfitPct: number;
  trailingStopPct: number;
  stopLossPct: number;
  maxHoldHours: number;
}

export interface PaperPortfolioSummary {
  id: string;
  chain: PaperChain;
  enabled: boolean;
  strategyMode: PaperStrategyMode;
  initialBalanceUsd: number;
  cashUsd: number;
  positionsValueUsd: number;
  totalEquityUsd: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  totalPnlUsd: number;
  roiPct: number;
  maxDrawdownPct: number;
  openPositionCount: number;
  closedPositionCount: number;
  winRatePct: number | null;
  profitFactor: number | null;
  totalFrictionUsd: number;
  config: PaperStrategyConfig;
  resetAt: string;
  updatedAt: string;
}

export interface PaperPositionItem {
  id: string;
  chain: PaperChain;
  tokenAddress: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  status: PaperPositionStatus;
  entrySource: PaperEntrySource;
  signalId: string | null;
  entryPriceUsd: number;
  currentPriceUsd: number;
  peakPriceUsd: number;
  initialQuantity: number;
  remainingQuantity: number;
  costUsd: number;
  remainingCostUsd: number;
  currentValueUsd: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  totalPnlUsd: number;
  pnlPct: number;
  partialExitTaken: boolean;
  exitReason: string | null;
  openedAt: string;
  closedAt: string | null;
}

export interface PaperTradeItem {
  id: string;
  positionId: string;
  chain: PaperChain;
  tokenAddress: string;
  symbol: string;
  side: PaperTradeSide;
  entrySource: PaperEntrySource;
  priceUsd: number;
  quantity: number;
  grossUsd: number;
  feeUsd: number;
  slippageUsd: number;
  gasUsd: number;
  netUsd: number;
  realizedPnlUsd: number | null;
  reason: string;
  signalId: string | null;
  executedAt: string;
}

export interface PaperEquityPoint {
  totalEquityUsd: number;
  cashUsd: number;
  positionsValueUsd: number;
  unrealizedPnlUsd: number;
  realizedPnlUsd: number;
  roiPct: number;
  drawdownPct: number;
  sampledAt: string;
}

export interface PaperSourceAttributionRow {
  source: PaperEntrySource;
  closedCount: number;
  winCount: number;
  winRatePct: number | null;
  totalPnlUsd: number;
  avgPnlPct: number | null;
}

export interface PaperExitAttributionRow {
  reason: string;
  count: number;
  totalPnlUsd: number;
}

export interface PaperDashboardResponse {
  portfolio: PaperPortfolioSummary;
  openPositions: PaperPositionItem[];
  closedPositions?: PaperPositionItem[];
  recentTrades: PaperTradeItem[];
  equityCurve: PaperEquityPoint[];
}

export interface PaperAnalyticsResponse {
  chain: PaperChain;
  windowDays: number;
  generatedAt: string;
  closedCount: number;
  winCount: number;
  lossCount: number;
  winRatePct: number | null;
  profitFactor: number | null;
  totalRealizedPnlUsd: number;
  avgWinUsd: number | null;
  avgLossUsd: number | null;
  bestTradePnlUsd: number | null;
  worstTradePnlUsd: number | null;
  avgHoldMinutes: number | null;
  totalFrictionUsd: number;
  maxDrawdownPct: number;
  bySource: PaperSourceAttributionRow[];
  byExitReason: PaperExitAttributionRow[];
  equityCurve: PaperEquityPoint[];
}

export interface PaperEvaluateResponse {
  chain: PaperChain;
  evaluatedAt: string;
  openedCount: number;
  closedCount: number;
  partialExitCount: number;
  skippedReason: string | null;
  dashboard: PaperDashboardResponse;
}

export type PaperTimelineStepStatus = 'COMPLETED' | 'ACTIVE' | 'ALERT' | 'PENDING';

export interface PaperTimelineStep {
  stepNumber: number;
  code:
    | 'SIGNAL_CAPTURED'
    | 'RISK_CHECK'
    | 'ENTRY_FILLED'
    | 'HOLDING_AND_TP'
    | 'RISK_EXIT_GUARD'
    | 'SETTLED';
  title: string;
  status: PaperTimelineStepStatus;
  timestamp: string | null;
  metaLabel: string | null;
  description: string;
  calloutText: string | null;
}

export interface PaperPositionTimelineResponse {
  position: PaperPositionItem;
  progressPct: number;
  currentStageTitle: string;
  counts: {
    completed: number;
    active: number;
    alert: number;
    pending: number;
  };
  steps: PaperTimelineStep[];
}
