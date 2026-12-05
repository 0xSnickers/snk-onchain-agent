import type {
  ScannerChain,
  ScannerLifecycleStage,
  ScannerMarketRegime,
  ScannerSignalDetails,
  ScannerSignalState,
  ScannerTier,
} from "../../../../packages/contracts/src/scanner";

export interface RawCandidateSample {
  chain: ScannerChain;
  tokenAddress: string;
  tokenAddressNormalized: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  platform: string | null;
  url: string;
  source: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  volume1hUsd: number | null;
  volume24hUsd: number | null;
  change1hPercent: number | null;
  holders: number | null;
  buys1h: number | null;
  sells1h: number | null;
  smartWalletBuys: number;
  smartWalletSells: number;
  smartWalletNetUsd: number;
  top10HolderPercent: number | null;
  isHoneypot: boolean | null;
  renounced: boolean | null;
  renouncedFreeze?: boolean | null;
  bundlerRatePercent?: number | null;
  ratTraderPercent?: number | null;
  devHoldPercent?: number | null;
  sellTaxPercent?: number | null;
  poolBurnedRatio: number | null;
  launchpadProgress: number | null;
  rankPosition: number | null;
  tokenCreatedAt: Date | null;
  sampledAt: Date;
}

export interface SnapshotRecord {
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
  smartWalletNetUsd: number | null;
  top10HolderPercent: number | null;
  launchpadProgress?: number | null;
  rankPosition: number | null;
  sampledAt: Date;
}

export interface ExistingSignalRecord {
  id: string;
  chain: string;
  tokenAddressNormalized: string;
  state: string;
  tier: string;
  triggeredTier?: string | null;
  liquidityUsd: number | null;
  triggeredAt: Date | null;
  triggerPriceUsd: number | null;
  peakPriceSinceTrigger: number | null;
  troughPriceSinceTrigger: number | null;
  invalidatedAt: Date | null;
  invalidatedPriceUsd: number | null;
  postInvalidationLowUsd?: number | null;
  invalidationReason: string | null;
  firstSeenAt: Date;
}

export interface FollowUpSignalSeed extends ExistingSignalRecord {
  tokenAddress: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  platform: string | null;
  url: string;
  lastEvaluatedAt: Date;
}

export interface EvaluatedSignal {
  sample: RawCandidateSample;
  lifecycleStage: ScannerLifecycleStage;
  state: ScannerSignalState;
  tier: ScannerTier;
  marketRegime: ScannerMarketRegime;
  compositeScore: number;
  confidence: number;
  crossSectionalPercentile: number;
  maxPositionUsd: number | null;
  antiChaseDeviationPct: number | null;
  snapshotCount: number;
  details: ScannerSignalDetails;
  triggeredAt: Date | null;
  triggeredTier?: ScannerTier | null;
  triggerPriceUsd: number | null;
  peakPriceSinceTrigger: number | null;
  troughPriceSinceTrigger: number | null;
  invalidatedAt: Date | null;
  invalidatedPriceUsd: number | null;
  postInvalidationLowUsd?: number | null;
  invalidationReason: string | null;
}

export function normalizeScannerAddress(
  chain: ScannerChain,
  address: string,
): string {
  return chain === "bsc" ? address.toLowerCase() : address;
}
