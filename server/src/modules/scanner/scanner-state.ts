import type {
  ScannerMarketRegime,
  ScannerSignalState,
  ScannerTier,
} from "../../../../packages/contracts/src/scanner";
import type { ExistingSignalRecord } from "./scanner.types";

const LIQUIDITY_IMPACT_RATIO = 0.015;
const PLATINUM_CAP_USD = 500;
const SILVER_CAP_USD = 200;
const COLD_CAP_MULTIPLIER = 0.6;

export interface StateTransitionInput {
  existing: ExistingSignalRecord | undefined;
  gatePassed: boolean;
  tier: ScannerTier;
  currentPrice: number | null;
  currentLiquidity: number | null;
  sameSourceCount: number;
  decelChannelsCount: number;
  percentile: number;
  smartMoneyOut: boolean;
  now: Date;
}

export interface StateTransitionOutput {
  state: ScannerSignalState;
  tier: ScannerTier;
  triggeredAt: Date | null;
  triggerPriceUsd: number | null;
  peakPriceSinceTrigger: number | null;
  troughPriceSinceTrigger: number | null;
  invalidatedAt: Date | null;
  invalidatedPriceUsd: number | null;
  invalidationReason: string | null;
  invalidationRules: string[];
}

export function computeLiquidityCapUsd(
  tier: ScannerTier,
  liquidityUsd: number | null,
  regime: ScannerMarketRegime,
): number | null {
  if (tier === "NONE" || tier === "WATCH") return null;
  const tierCap = tier === "PLATINUM" ? PLATINUM_CAP_USD : SILVER_CAP_USD;
  const budgetCap = tierCap * (regime === "COLD" ? COLD_CAP_MULTIPLIER : 1);
  if (liquidityUsd === null || liquidityUsd <= 0) {
    return Math.round(budgetCap * 0.5);
  }
  return Math.max(10, Math.round(Math.min(budgetCap, liquidityUsd * LIQUIDITY_IMPACT_RATIO)));
}

export function resolveSignalTransition(
  input: StateTransitionInput,
): StateTransitionOutput {
  const { existing, gatePassed, currentPrice, now } = input;
  let tier = input.tier;
  const wasActive =
    existing?.state === "ACTIVE_SILVER" ||
    existing?.state === "ACTIVE_PLATINUM";

  let triggeredAt = existing?.triggeredAt ?? null;
  let triggerPriceUsd = existing?.triggerPriceUsd ?? null;
  let peakPriceSinceTrigger = existing?.peakPriceSinceTrigger ?? null;
  let troughPriceSinceTrigger = existing?.troughPriceSinceTrigger ?? null;
  let invalidatedAt = existing?.invalidatedAt ?? null;
  let invalidatedPriceUsd = existing?.invalidatedPriceUsd ?? null;
  let invalidationReason = existing?.invalidationReason ?? null;

  if (wasActive && currentPrice !== null && currentPrice > 0) {
    peakPriceSinceTrigger =
      peakPriceSinceTrigger === null
        ? currentPrice
        : Math.max(peakPriceSinceTrigger, currentPrice);
    troughPriceSinceTrigger =
      troughPriceSinceTrigger === null
        ? currentPrice
        : Math.min(troughPriceSinceTrigger, currentPrice);
  }

  let state: ScannerSignalState;
  if (!gatePassed) {
    if (wasActive) {
      state = "INVALIDATED";
      tier = "NONE";
      invalidatedAt = now;
      invalidatedPriceUsd = currentPrice;
      invalidationReason = "STAGE0_GATE_BREACHED";
    } else {
      state = "BLOCKED_GATE";
      tier = "NONE";
    }
  } else if (wasActive) {
    const stopBroken =
      triggerPriceUsd !== null &&
      currentPrice !== null &&
      currentPrice < triggerPriceUsd * 0.78;
    const liqDrained =
      existing?.liquidityUsd != null &&
      existing.liquidityUsd > 0 &&
      input.currentLiquidity !== null &&
      input.currentLiquidity < existing.liquidityUsd * 0.65;
    const momentumCollapsed =
      input.decelChannelsCount >= 2 && input.percentile < 35;

    if (stopBroken || liqDrained || momentumCollapsed || input.smartMoneyOut) {
      state = "INVALIDATED";
      tier = "NONE";
      invalidatedAt = now;
      invalidatedPriceUsd = currentPrice;
      invalidationReason = stopBroken
        ? "STRUCTURE_STOP_BROKEN"
        : liqDrained
          ? "LIQUIDITY_DRAINED"
          : input.smartMoneyOut
            ? "SMART_MONEY_EXITED"
            : "MOMENTUM_COLLAPSED";
    } else if (tier === "PLATINUM") {
      state = "ACTIVE_PLATINUM";
    } else if (tier === "SILVER") {
      state = "ACTIVE_SILVER";
    } else {
      state = "COOLING";
    }
  } else if (tier === "PLATINUM" || tier === "SILVER") {
    state = tier === "PLATINUM" ? "ACTIVE_PLATINUM" : "ACTIVE_SILVER";
    triggeredAt = now;
    triggerPriceUsd = currentPrice;
    peakPriceSinceTrigger = currentPrice;
    troughPriceSinceTrigger = currentPrice;
    invalidatedAt = null;
    invalidatedPriceUsd = null;
    invalidationReason = null;
  } else {
    state = input.sameSourceCount < 2 ? "WARMING_UP" : "CANDIDATE";
  }

  const stopPriceText =
    currentPrice !== null && currentPrice > 0
      ? `跌破 $${(currentPrice * 0.78).toPrecision(4)}（-22% 结构止损）`
      : "跌破触发价 -22% 结构位";

  return {
    state,
    tier,
    triggeredAt,
    triggerPriceUsd,
    peakPriceSinceTrigger,
    troughPriceSinceTrigger,
    invalidatedAt,
    invalidatedPriceUsd,
    invalidationReason,
    invalidationRules: [
      stopPriceText,
      "池子流动性单轮骤降超 35% 立即强制失效",
      "追踪聪明钱转净流出或 ≥2 维动能减速且排名跌破 P35",
    ],
  };
}
