import type { ScannerScanRun } from "@prisma/client";
import { resolveSignalEntryTier } from "./scanner-mapper";
import type {
  ScannerChain,
  ScannerGateFunnelRow,
  ScannerMarketRegime,
  ScannerOperationalHealth,
  ScannerShadowCaseItem,
  ScannerShadowReportResponse,
  ScannerSignalItem,
  ScannerSourceStatus,
  ScannerTierLiftRow,
} from "../../../../packages/contracts/src/scanner";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function meanOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  return round2(values.reduce((a, b) => a + b, 0) / values.length);
}

function medianOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const val =
    sorted.length % 2 === 1
      ? sorted[mid]!
      : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return round2(val);
}

function buildTierRow(
  bucket: ScannerTierLiftRow["bucket"],
  items: ScannerSignalItem[],
): ScannerTierLiftRow {
  const mfes = items
    .map((i) => i.shadow.mfePercent)
    .filter((v): v is number => v !== null);
  const maes = items
    .map((i) => i.shadow.maePercent)
    .filter((v): v is number => v !== null);
  const wins = mfes.filter((v) => v >= 15).length;

  return {
    bucket,
    count: items.length,
    winRate15Pct: mfes.length > 0 ? round2((wins / mfes.length) * 100) : null,
    avgMfePercent: meanOrNull(mfes),
    medianMfePercent: medianOrNull(mfes),
    avgMaePercent: meanOrNull(maes),
  };
}

function toCaseItem(i: ScannerSignalItem): ScannerShadowCaseItem {
  return {
    id: i.id,
    symbol: i.symbol,
    tokenAddress: i.tokenAddress,
    state: i.state,
    tier: i.tier,
    triggerPriceUsd: i.shadow.triggerPriceUsd,
    currentPriceUsd: i.priceUsd,
    mfePercent: i.shadow.mfePercent,
    maePercent: i.shadow.maePercent,
    invalidationReason: i.shadow.invalidationReason,
    triggeredAt: i.shadow.triggeredAt,
  };
}

export function buildScannerShadowReport(
  chain: ScannerChain,
  signals: ScannerSignalItem[],
  runs: ScannerScanRun[],
  windowDays: number,
  now = new Date(),
): ScannerShadowReportResponse {
  const evaluated = signals.filter(
    (s) => s.shadow.triggeredAt !== null && s.shadow.mfePercent !== null,
  );

  const tierLift: ScannerTierLiftRow[] = [
    buildTierRow(
      "PLATINUM",
      evaluated.filter((s) => resolveSignalEntryTier(s) === "PLATINUM"),
    ),
    buildTierRow(
      "SILVER",
      evaluated.filter((s) => resolveSignalEntryTier(s) === "SILVER"),
    ),
    buildTierRow(
      "COOLING",
      evaluated.filter((s) => s.state === "COOLING"),
    ),
    buildTierRow(
      "INVALIDATED",
      evaluated.filter((s) => s.state === "INVALIDATED"),
    ),
  ];

  // Gate funnel counts across all tracked signals
  const gateMap = new Map<string, { failCount: number; unknownCount: number }>();
  for (const sig of signals) {
    for (const g of sig.details.gates) {
      if (g.status === "PASS") continue;
      const cur = gateMap.get(g.code) ?? { failCount: 0, unknownCount: 0 };
      if (g.status === "FAIL") cur.failCount += 1;
      else if (g.status === "UNKNOWN") cur.unknownCount += 1;
      gateMap.set(g.code, cur);
    }
  }
  const gateFunnel: ScannerGateFunnelRow[] = [...gateMap.entries()]
    .map(([code, c]) => ({ code, ...c }))
    .sort((a, b) => b.failCount - a.failCount || b.unknownCount - a.unknownCount);

  // Operational health across scan runs
  const durations = runs
    .map((r) => Math.max(0, r.finishedAt.getTime() - r.startedAt.getTime()))
    .sort((a, b) => a - b);
  const p95DurationMs =
    durations.length > 0
      ? durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.95))]!
      : null;

  const regimeCounts: Record<ScannerMarketRegime, number> = {
    HOT: 0,
    NORMAL: 0,
    COLD: 0,
  };
  const sourceStats = new Map<string, { total: number; okCount: number; failCount: number }>();

  for (const run of runs) {
    const reg = run.marketRegime as ScannerMarketRegime;
    if (reg in regimeCounts) regimeCounts[reg] += 1;
    const sources = Array.isArray(run.sourcesJson)
      ? (run.sourcesJson as unknown as ScannerSourceStatus[])
      : [];
    for (const src of sources) {
      const cur = sourceStats.get(src.source) ?? {
        total: 0,
        okCount: 0,
        failCount: 0,
      };
      cur.total += 1;
      if (src.ok) cur.okCount += 1;
      else cur.failCount += 1;
      sourceStats.set(src.source, cur);
    }
  }

  const health: ScannerOperationalHealth = {
    runCount: runs.length,
    avgDurationMs:
      durations.length > 0
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : null,
    p95DurationMs,
    regimeCounts,
    sourceReliability: [...sourceStats.entries()].map(([source, s]) => ({
      source,
      ...s,
    })),
  };

  const topWinners = [...evaluated]
    .sort((a, b) => (b.shadow.mfePercent ?? -Infinity) - (a.shadow.mfePercent ?? -Infinity))
    .slice(0, 5)
    .map(toCaseItem);

  const topDrawdowns = [...evaluated]
    .sort((a, b) => (a.shadow.maePercent ?? Infinity) - (b.shadow.maePercent ?? Infinity))
    .slice(0, 5)
    .map(toCaseItem);

  const protectionPcts = evaluated
    .filter((s) => s.state === "INVALIDATED")
    .map((s) => s.shadow.invalidationProtectionPct ?? null)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  return {
    chain,
    generatedAt: now.toISOString(),
    windowDays,
    totalSignals: signals.length,
    evaluatedCount: evaluated.length,
    avgInvalidationProtectionPct: meanOrNull(protectionPcts),
    tierLift,
    gateFunnel,
    health,
    topWinners,
    topDrawdowns,
  };
}
