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
const TIME_STOP_MS = 4 * 3_600_000;
const TIME_STOP_MIN_GAIN_RATIO = 1.1;
const REENTRY_COOLDOWN_MS = 60 * 60_000;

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
  triggeredTier: ScannerTier | null;
  triggerPriceUsd: number | null;
  peakPriceSinceTrigger: number | null;
  troughPriceSinceTrigger: number | null;
  invalidatedAt: Date | null;
  invalidatedPriceUsd: number | null;
  postInvalidationLowUsd: number | null;
  invalidationReason: string | null;
  invalidationRules: string[];
}

function resolveExistingTriggeredTier(
  existing: ExistingSignalRecord | undefined,
): ScannerTier | null {
  if (!existing) return null;
  if (existing.triggeredTier === "PLATINUM" || existing.triggeredTier === "SILVER") {
    return existing.triggeredTier;
  }
  if (existing.tier === "PLATINUM" || existing.tier === "SILVER") {
    return existing.tier;
  }
  if (existing.state === "ACTIVE_PLATINUM") return "PLATINUM";
  if (existing.state === "ACTIVE_SILVER") return "SILVER";
  return null;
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
  const wasLive =
    existing?.state === "ACTIVE_SILVER" ||
    existing?.state === "ACTIVE_PLATINUM" ||
    existing?.state === "COOLING";
  const wasInvalidated = existing?.state === "INVALIDATED";

  let triggeredAt = existing?.triggeredAt ?? null;
  let triggeredTier = resolveExistingTriggeredTier(existing);
  let triggerPriceUsd = existing?.triggerPriceUsd ?? null;
  let peakPriceSinceTrigger = existing?.peakPriceSinceTrigger ?? null;
  let troughPriceSinceTrigger = existing?.troughPriceSinceTrigger ?? null;
  let invalidatedAt = existing?.invalidatedAt ?? null;
  let invalidatedPriceUsd = existing?.invalidatedPriceUsd ?? null;
  let postInvalidationLowUsd = existing?.postInvalidationLowUsd ?? null;
  let invalidationReason = existing?.invalidationReason ?? null;

  if (wasLive && currentPrice !== null && currentPrice > 0) {
    peakPriceSinceTrigger =
      peakPriceSinceTrigger === null
        ? currentPrice
        : Math.max(peakPriceSinceTrigger, currentPrice);
    troughPriceSinceTrigger =
      troughPriceSinceTrigger === null
        ? currentPrice
        : Math.min(troughPriceSinceTrigger, currentPrice);
  }

  if (wasInvalidated && currentPrice !== null && currentPrice > 0) {
    postInvalidationLowUsd =
      postInvalidationLowUsd === null
        ? currentPrice
        : Math.min(postInvalidationLowUsd, currentPrice);
  }

  const inReentryCooldown =
    wasInvalidated &&
    invalidatedAt !== null &&
    now.getTime() - invalidatedAt.getTime() < REENTRY_COOLDOWN_MS;

  let state: ScannerSignalState;
  if (!gatePassed) {
    if (wasLive) {
      state = "INVALIDATED";
      tier = "NONE";
      invalidatedAt = now;
      invalidatedPriceUsd = currentPrice;
      postInvalidationLowUsd = currentPrice;
      invalidationReason = "STAGE0_GATE_BREACHED";
    } else if (wasInvalidated) {
      state = "INVALIDATED";
      tier = "NONE";
    } else {
      state = "BLOCKED_GATE";
      tier = "NONE";
    }
  } else if (wasLive) {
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
    const timeStopExpired =
      triggeredAt !== null &&
      triggerPriceUsd !== null &&
      triggerPriceUsd > 0 &&
      now.getTime() - triggeredAt.getTime() >= TIME_STOP_MS &&
      (peakPriceSinceTrigger ?? currentPrice ?? 0) <
        triggerPriceUsd * TIME_STOP_MIN_GAIN_RATIO &&
      tier !== "PLATINUM";

    if (
      stopBroken ||
      liqDrained ||
      momentumCollapsed ||
      input.smartMoneyOut ||
      timeStopExpired
    ) {
      state = "INVALIDATED";
      tier = "NONE";
      invalidatedAt = now;
      invalidatedPriceUsd = currentPrice;
      postInvalidationLowUsd = currentPrice;
      invalidationReason = stopBroken
        ? "STRUCTURE_STOP_BROKEN"
        : liqDrained
          ? "LIQUIDITY_DRAINED"
          : input.smartMoneyOut
            ? "SMART_MONEY_EXITED"
            : momentumCollapsed
              ? "MOMENTUM_COLLAPSED"
              : "TIME_STOP_EXPIRED";
    } else if (tier === "PLATINUM") {
      state = "ACTIVE_PLATINUM";
      triggeredTier = "PLATINUM";
    } else if (tier === "SILVER") {
      state = "ACTIVE_SILVER";
      triggeredTier = triggeredTier ?? "SILVER";
    } else {
      state = "COOLING";
    }
  } else if (inReentryCooldown) {
    state = "INVALIDATED";
    tier = "NONE";
  } else if (tier === "PLATINUM" || tier === "SILVER") {
    state = tier === "PLATINUM" ? "ACTIVE_PLATINUM" : "ACTIVE_SILVER";
    triggeredAt = now;
    triggeredTier = tier;
    triggerPriceUsd = currentPrice;
    peakPriceSinceTrigger = currentPrice;
    troughPriceSinceTrigger = currentPrice;
    invalidatedAt = null;
    invalidatedPriceUsd = null;
    postInvalidationLowUsd = null;
    invalidationReason = null;
  } else if (wasInvalidated) {
    // Keep invalidated record intact until a fresh qualified re-entry occurs
    state = "INVALIDATED";
    tier = "NONE";
  } else {
    state = input.sameSourceCount < 2 ? "WARMING_UP" : "CANDIDATE";
  }

  const stopPriceText =
    triggerPriceUsd !== null && triggerPriceUsd > 0 && wasLive
      ? `跌破 $${(triggerPriceUsd * 0.78).toPrecision(4)}（触发价 -22% 结构止损）`
      : currentPrice !== null && currentPrice > 0
        ? `跌破 $${(currentPrice * 0.78).toPrecision(4)}（-22% 结构止损）`
        : "跌破触发价 -22% 结构位";

  return {
    state,
    tier,
    triggeredAt,
    triggeredTier,
    triggerPriceUsd,
    peakPriceSinceTrigger,
    troughPriceSinceTrigger,
    invalidatedAt,
    invalidatedPriceUsd,
    postInvalidationLowUsd,
    invalidationReason,
    invalidationRules: [
      stopPriceText,
      "池子流动性单轮骤降超 35% 立即强制失效",
      "追踪聪明钱转净流出、≥2 维动能减速跌破 P35，或触发 4h 涨幅不足 +10% 超时止损",
    ],
  };
}
