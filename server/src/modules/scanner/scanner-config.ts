import type {
  ScannerChain,
  ScannerLifecycleStage,
} from "../../../../packages/contracts/src/scanner";

export interface ScannerChainConfig {
  minDexLiquidityUsd: number;
  platinumLiquidityUsd: number;
  regimeHotMedianVol1h: number;
  regimeColdMedianVol1h: number;
  max1hChangeCircuitBreaker: number;
  maxAntiChaseDeviationPct: number;
  capitalRiseBar: number;
  capitalFallBar: number;
  priceRiseBar: number;
  priceFallBar: number;
  minPoolBurnedRatio: number;
}

export interface LifecycleResonanceConfig {
  silverMinActive: number;
  platinumMinActive: number;
  platinumMinAccel: number;
  silverMaxAntiChase: number;
  platinumMaxAntiChase: number;
  requireCapitalOrChips: boolean;
}

const CHAIN_CONFIGS: Record<ScannerChain, ScannerChainConfig> = {
  bsc: {
    minDexLiquidityUsd: 10_000,
    platinumLiquidityUsd: 35_000,
    regimeHotMedianVol1h: 50_000,
    regimeColdMedianVol1h: 10_000,
    max1hChangeCircuitBreaker: 180,
    maxAntiChaseDeviationPct: 45,
    capitalRiseBar: 0.8,
    capitalFallBar: -0.8,
    priceRiseBar: 0.35,
    priceFallBar: -0.45,
    minPoolBurnedRatio: 0.5,
  },
  solana: {
    minDexLiquidityUsd: 12_000,
    platinumLiquidityUsd: 40_000,
    regimeHotMedianVol1h: 80_000,
    regimeColdMedianVol1h: 15_000,
    max1hChangeCircuitBreaker: 220,
    maxAntiChaseDeviationPct: 50,
    capitalRiseBar: 1.0,
    capitalFallBar: -1.0,
    priceRiseBar: 0.45,
    priceFallBar: -0.55,
    minPoolBurnedRatio: 0.5,
  },
};

const LIFECYCLE_CONFIGS: Record<
  ScannerLifecycleStage,
  LifecycleResonanceConfig
> = {
  LAUNCHPAD_PRE: {
    silverMinActive: 2,
    platinumMinActive: 2,
    platinumMinAccel: 1,
    silverMaxAntiChase: 35,
    platinumMaxAntiChase: 25,
    requireCapitalOrChips: true,
  },
  MIGRATED_FRESH: {
    silverMinActive: 2,
    platinumMinActive: 3,
    platinumMinAccel: 1,
    silverMaxAntiChase: 32,
    platinumMaxAntiChase: 22,
    requireCapitalOrChips: true,
  },
  SECONDARY_ACTIVE: {
    silverMinActive: 2,
    platinumMinActive: 3,
    platinumMinAccel: 2,
    silverMaxAntiChase: 30,
    platinumMaxAntiChase: 18,
    requireCapitalOrChips: false,
  },
};

export function getScannerChainConfig(chain: ScannerChain): ScannerChainConfig {
  return CHAIN_CONFIGS[chain] ?? CHAIN_CONFIGS.bsc;
}

export function getLifecycleResonanceConfig(
  stage: ScannerLifecycleStage,
): LifecycleResonanceConfig {
  return LIFECYCLE_CONFIGS[stage] ?? LIFECYCLE_CONFIGS.SECONDARY_ACTIVE;
}
