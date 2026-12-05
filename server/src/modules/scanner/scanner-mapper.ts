import type { ScannerSignal, ScannerSnapshot } from "@prisma/client";
import type {
  ScannerBoardSummary,
  ScannerChain,
  ScannerLifecycleStage,
  ScannerMarketRegime,
  ScannerShadowSummary,
  ScannerSignalDetails,
  ScannerSignalItem,
  ScannerSignalState,
  ScannerSnapshotPoint,
  ScannerTier,
} from "../../../../packages/contracts/src/scanner";

const STATE_PRIORITY: Record<ScannerSignalState, number> = {
  ACTIVE_PLATINUM: 0,
  ACTIVE_SILVER: 1,
  COOLING: 2,
  CANDIDATE: 3,
  WARMING_UP: 4,
  INVALIDATED: 5,
  BLOCKED_GATE: 6,
};

function calcPct(target: number | null, base: number | null): number | null {
  if (target === null || base === null || base <= 0) return null;
  return Math.round(((target - base) / base) * 10000) / 100;
}

function calcProtectionPct(
  invalidatedPrice: number | null,
  postLow: number | null,
): number | null {
  if (
    invalidatedPrice === null ||
    postLow === null ||
    invalidatedPrice <= 0 ||
    postLow <= 0
  ) {
    return null;
  }
  return Math.round(((invalidatedPrice - postLow) / invalidatedPrice) * 10000) / 100;
}

export function resolveSignalEntryTier(
  item: ScannerSignalItem,
): "PLATINUM" | "SILVER" | null {
  if (
    item.shadow.triggeredTier === "PLATINUM" ||
    item.shadow.triggeredTier === "SILVER"
  ) {
    return item.shadow.triggeredTier;
  }
  if (item.tier === "PLATINUM" || item.state === "ACTIVE_PLATINUM") {
    return "PLATINUM";
  }
  if (item.tier === "SILVER" || item.state === "ACTIVE_SILVER") {
    return "SILVER";
  }
  return null;
}

function meanOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  return Math.round((sum / values.length) * 100) / 100;
}

function parseDetails(raw: unknown): ScannerSignalDetails {
  const obj = (
    raw && typeof raw === "object" ? raw : {}
  ) as Partial<ScannerSignalDetails>;
  return {
    gates: Array.isArray(obj.gates) ? obj.gates : [],
    momentum: Array.isArray(obj.momentum) ? obj.momentum : [],
    conflicts: Array.isArray(obj.conflicts) ? obj.conflicts : [],
    reasons: Array.isArray(obj.reasons) ? obj.reasons : [],
    invalidationRules: Array.isArray(obj.invalidationRules)
      ? obj.invalidationRules
      : [],
    degradedReasons: Array.isArray(obj.degradedReasons)
      ? obj.degradedReasons
      : [],
  };
}

export function mapScannerSignalRow(r: ScannerSignal): ScannerSignalItem {
  return {
    id: r.id,
    chain: r.chain as ScannerChain,
    tokenAddress: r.tokenAddress,
    symbol: r.symbol,
    name: r.name,
    imageUrl: r.imageUrl,
    platform: r.platform,
    url: r.url,
    lifecycleStage: r.lifecycleStage as ScannerLifecycleStage,
    state: r.state as ScannerSignalState,
    tier: r.tier as ScannerTier,
    marketRegime: r.marketRegime as ScannerMarketRegime,
    compositeScore: r.compositeScore,
    confidence: r.confidence,
    crossSectionalPercentile: r.crossSectionalPercentile,
    priceUsd: r.priceUsd,
    liquidityUsd: r.liquidityUsd,
    marketCapUsd: r.marketCapUsd,
    volume1hUsd: r.volume1hUsd,
    change1hPercent: r.change1hPercent,
    holders: r.holders,
    smartWalletBuys1h: r.smartWalletBuys1h,
    smartWalletSells1h: r.smartWalletSells1h,
    maxPositionUsd: r.maxPositionUsd,
    antiChaseDeviationPct: r.antiChaseDeviationPct,
    snapshotCount: r.snapshotCount,
    details: parseDetails(r.detailsJson),
    shadow: {
      triggeredAt: r.triggeredAt?.toISOString() ?? null,
      triggeredTier:
        r.triggeredTier === "PLATINUM" || r.triggeredTier === "SILVER"
          ? (r.triggeredTier as ScannerTier)
          : r.tier === "PLATINUM" || r.tier === "SILVER"
            ? (r.tier as ScannerTier)
            : null,
      triggerPriceUsd: r.triggerPriceUsd,
      peakPriceSinceTrigger: r.peakPriceSinceTrigger,
      troughPriceSinceTrigger: r.troughPriceSinceTrigger,
      mfePercent: calcPct(r.peakPriceSinceTrigger, r.triggerPriceUsd),
      maePercent: calcPct(r.troughPriceSinceTrigger, r.triggerPriceUsd),
      invalidatedAt: r.invalidatedAt?.toISOString() ?? null,
      invalidatedPriceUsd: r.invalidatedPriceUsd,
      postInvalidationLowUsd: r.postInvalidationLowUsd ?? null,
      invalidationProtectionPct: calcProtectionPct(
        r.invalidatedPriceUsd,
        r.postInvalidationLowUsd ?? null,
      ),
      invalidationReason: r.invalidationReason,
    },
    firstSeenAt: r.firstSeenAt.toISOString(),
    lastEvaluatedAt: r.lastEvaluatedAt.toISOString(),
  };
}

export function sortScannerSignals(
  items: ScannerSignalItem[],
): ScannerSignalItem[] {
  return [...items].sort((a, b) => {
    const pa = STATE_PRIORITY[a.state] ?? 9;
    const pb = STATE_PRIORITY[b.state] ?? 9;
    if (pa !== pb) return pa - pb;
    if (b.compositeScore !== a.compositeScore) {
      return b.compositeScore - a.compositeScore;
    }
    return Date.parse(b.lastEvaluatedAt) - Date.parse(a.lastEvaluatedAt);
  });
}

export function computeBoardSummary(
  items: ScannerSignalItem[],
): ScannerBoardSummary {
  return {
    totalTracked: items.length,
    activeCount: items.filter(
      (i) => i.state === "ACTIVE_PLATINUM" || i.state === "ACTIVE_SILVER",
    ).length,
    platinumCount: items.filter((i) => i.state === "ACTIVE_PLATINUM").length,
    silverCount: items.filter((i) => i.state === "ACTIVE_SILVER").length,
    coolingCount: items.filter((i) => i.state === "COOLING").length,
    invalidatedCount: items.filter((i) => i.state === "INVALIDATED").length,
    blockedCount: items.filter((i) => i.state === "BLOCKED_GATE").length,
    warmingUpCount: items.filter((i) => i.state === "WARMING_UP").length,
  };
}

export function computeShadowSummary(
  items: ScannerSignalItem[],
): ScannerShadowSummary {
  const evaluated = items.filter(
    (i) => i.shadow.mfePercent !== null && i.shadow.maePercent !== null,
  );
  return {
    evaluatedCount: evaluated.length,
    avgMfePercent: meanOrNull(evaluated.map((i) => i.shadow.mfePercent!)),
    avgMaePercent: meanOrNull(evaluated.map((i) => i.shadow.maePercent!)),
    platinumAvgMfePercent: meanOrNull(
      evaluated
        .filter((i) => resolveSignalEntryTier(i) === "PLATINUM")
        .map((i) => i.shadow.mfePercent!),
    ),
    silverAvgMfePercent: meanOrNull(
      evaluated
        .filter((i) => resolveSignalEntryTier(i) === "SILVER")
        .map((i) => i.shadow.mfePercent!),
    ),
  };
}

export function filterScannerSignals(
  items: ScannerSignalItem[],
  stateFilter?: string,
  stageFilter?: string,
): ScannerSignalItem[] {
  return items.filter((item) => {
    if (stageFilter && stageFilter !== "ALL" && item.lifecycleStage !== stageFilter) {
      return false;
    }
    if (!stateFilter || stateFilter === "ALL") return true;
    if (stateFilter === "ACTIVE") {
      return item.state === "ACTIVE_PLATINUM" || item.state === "ACTIVE_SILVER";
    }
    if (stateFilter === "PLATINUM") return item.state === "ACTIVE_PLATINUM";
    if (stateFilter === "SILVER") return item.state === "ACTIVE_SILVER";
    if (stateFilter === "BLOCKED") return item.state === "BLOCKED_GATE";
    return item.state === stateFilter;
  });
}

export function mapScannerSnapshotRow(s: ScannerSnapshot): ScannerSnapshotPoint {
  return {
    id: s.id,
    source: s.source,
    priceUsd: s.priceUsd,
    liquidityUsd: s.liquidityUsd,
    marketCapUsd: s.marketCapUsd,
    volume1hUsd: s.volume1hUsd,
    change1hPercent: s.change1hPercent,
    holders: s.holders,
    buys1h: s.buys1h,
    sells1h: s.sells1h,
    smartWalletBuys: s.smartWalletBuys,
    smartWalletSells: s.smartWalletSells,
    rankPosition: s.rankPosition,
    sampledAt: s.sampledAt.toISOString(),
  };
}
