export type ScannerChain = 'bsc' | 'solana';

export type ScannerLifecycleStage =
  | 'LAUNCHPAD_PRE'
  | 'MIGRATED_FRESH'
  | 'SECONDARY_ACTIVE';

export type ScannerSignalState =
  | 'WARMING_UP'
  | 'CANDIDATE'
  | 'ACTIVE_SILVER'
  | 'ACTIVE_PLATINUM'
  | 'COOLING'
  | 'INVALIDATED'
  | 'BLOCKED_GATE';

export type ScannerTier = 'NONE' | 'WATCH' | 'SILVER' | 'PLATINUM';

export type ScannerMarketRegime = 'HOT' | 'NORMAL' | 'COLD';

export type ScannerChannelStatus =
  | 'ACCELERATING'
  | 'RISING'
  | 'FLAT'
  | 'DECELERATING'
  | 'MISSING';

export type ScannerGateStatus = 'PASS' | 'FAIL' | 'UNKNOWN';

export interface ScannerGateCheck {
  code: string;
  status: ScannerGateStatus;
  detail: string;
}

export interface ScannerMomentumChannel {
  channel: 'capital' | 'chips' | 'price' | 'attention';
  status: ScannerChannelStatus;
  score: number | null;
  velocity: number | null;
  acceleration: number | null;
  summary: string;
}

export interface ScannerSignalDetails {
  gates: ScannerGateCheck[];
  momentum: ScannerMomentumChannel[];
  conflicts: string[];
  reasons: string[];
  invalidationRules: string[];
  degradedReasons: string[];
}

export interface ScannerShadowMetrics {
  triggeredAt: string | null;
  triggeredTier?: ScannerTier | null;
  triggerPriceUsd: number | null;
  peakPriceSinceTrigger: number | null;
  troughPriceSinceTrigger: number | null;
  mfePercent: number | null;
  maePercent: number | null;
  invalidatedAt: string | null;
  invalidatedPriceUsd: number | null;
  postInvalidationLowUsd?: number | null;
  invalidationProtectionPct?: number | null;
  invalidationReason: string | null;
}

export interface ScannerSignalItem {
  id: string;
  chain: ScannerChain;
  tokenAddress: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  platform: string | null;
  url: string;
  lifecycleStage: ScannerLifecycleStage;
  state: ScannerSignalState;
  tier: ScannerTier;
  marketRegime: ScannerMarketRegime;
  compositeScore: number;
  confidence: number;
  crossSectionalPercentile: number;
  priceUsd: number | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  volume1hUsd: number | null;
  change1hPercent: number | null;
  holders: number | null;
  smartWalletBuys1h: number;
  smartWalletSells1h: number;
  maxPositionUsd: number | null;
  antiChaseDeviationPct: number | null;
  snapshotCount: number;
  details: ScannerSignalDetails;
  shadow: ScannerShadowMetrics;
  firstSeenAt: string;
  lastEvaluatedAt: string;
}

export interface ScannerSourceStatus {
  source: string;
  ok: boolean;
  count: number;
  errorCode: string | null;
  message: string | null;
}

export interface ScannerBoardSummary {
  totalTracked: number;
  activeCount: number;
  platinumCount: number;
  silverCount: number;
  coolingCount: number;
  invalidatedCount: number;
  blockedCount: number;
  warmingUpCount: number;
}

export interface ScannerShadowSummary {
  evaluatedCount: number;
  avgMfePercent: number | null;
  avgMaePercent: number | null;
  platinumAvgMfePercent: number | null;
  silverAvgMfePercent: number | null;
}

export type ScannerAlertKind =
  | 'PLATINUM_HIT'
  | 'SILVER_HIT'
  | 'COOLING_WARN'
  | 'INVALIDATED_EXIT';

export interface ScannerAlertItem {
  id: string;
  chain: ScannerChain;
  signalId: string;
  tokenAddress: string;
  symbol: string;
  kind: ScannerAlertKind;
  fromState: ScannerSignalState;
  toState: ScannerSignalState;
  tier: ScannerTier;
  priceUsd: number | null;
  maxPositionUsd: number | null;
  reason: string;
  createdAt: string;
  readAt: string | null;
}

export interface ScannerBoardResponse {
  chain: ScannerChain;
  marketRegime: ScannerMarketRegime;
  lastScanAt: string | null;
  lastScanDurationMs: number | null;
  autoScanEnabled: boolean;
  scanIntervalSec: number;
  snapshotRetentionDays: number;
  unreadAlertCount: number;
  recentAlerts: ScannerAlertItem[];
  summary: ScannerBoardSummary;
  shadowStats: ScannerShadowSummary;
  sources: ScannerSourceStatus[];
  items: ScannerSignalItem[];
}

export interface ScannerScanTriggerResponse {
  runId: string;
  chain: ScannerChain;
  status: 'SUCCEEDED' | 'PARTIAL' | 'FAILED';
  marketRegime: ScannerMarketRegime;
  universeCount: number;
  passedGateCount: number;
  activeCount: number;
  platinumCount: number;
  silverCount: number;
  sources: ScannerSourceStatus[];
  startedAt: string;
  finishedAt: string;
  board: ScannerBoardResponse;
}

export interface ScannerSnapshotPoint {
  id: string;
  source: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  volume1hUsd: number | null;
  change1hPercent: number | null;
  holders: number | null;
  buys1h: number | null;
  sells1h: number | null;
  smartWalletBuys: number | null;
  smartWalletSells: number | null;
  rankPosition: number | null;
  sampledAt: string;
}

export interface ScannerSignalDetailResponse {
  signal: ScannerSignalItem;
  snapshots: ScannerSnapshotPoint[];
}

export interface ScannerTierLiftRow {
  bucket: 'PLATINUM' | 'SILVER' | 'COOLING' | 'INVALIDATED';
  count: number;
  winRate15Pct: number | null;
  avgMfePercent: number | null;
  medianMfePercent: number | null;
  avgMaePercent: number | null;
}

export interface ScannerGateFunnelRow {
  code: string;
  failCount: number;
  unknownCount: number;
}

export interface ScannerOperationalHealth {
  runCount: number;
  avgDurationMs: number | null;
  p95DurationMs: number | null;
  regimeCounts: Record<ScannerMarketRegime, number>;
  sourceReliability: Array<{
    source: string;
    total: number;
    okCount: number;
    failCount: number;
  }>;
}

export interface ScannerShadowCaseItem {
  id: string;
  symbol: string;
  tokenAddress: string;
  state: ScannerSignalState;
  tier: ScannerTier;
  triggerPriceUsd: number | null;
  currentPriceUsd: number | null;
  mfePercent: number | null;
  maePercent: number | null;
  invalidationReason: string | null;
  triggeredAt: string | null;
}

export interface ScannerShadowReportResponse {
  chain: ScannerChain;
  generatedAt: string;
  windowDays: number;
  totalSignals: number;
  evaluatedCount: number;
  avgInvalidationProtectionPct?: number | null;
  tierLift: ScannerTierLiftRow[];
  gateFunnel: ScannerGateFunnelRow[];
  health: ScannerOperationalHealth;
  topWinners: ScannerShadowCaseItem[];
  topDrawdowns: ScannerShadowCaseItem[];
}
