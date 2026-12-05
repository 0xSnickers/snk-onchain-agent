import type {
  ScannerChannelStatus,
  ScannerMomentumChannel,
} from "../../../../packages/contracts/src/scanner";
import { getScannerChainConfig } from "./scanner-config";
import type { RawCandidateSample, SnapshotRecord } from "./scanner.types";

export interface DerivativeSeriesSummary {
  sameSourceCount: number;
  antiChaseDeviationPct: number | null;
  momentum: ScannerMomentumChannel[];
  degradedReasons: string[];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round = (v: number | null, d = 4) =>
  v === null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d;
const fmtSigned = (v: number, d = 2) => `${v >= 0 ? "+" : ""}${v.toFixed(d)}`;

function computeSeriesDerivatives(
  points: Array<{ value: number | null; tsMs: number }>,
  mode: "relative" | "invertedRank" | "linear",
): { velocity: number | null; acceleration: number | null } {
  const valid = points.filter(
    (p): p is { value: number; tsMs: number } =>
      p.value !== null && Number.isFinite(p.value),
  );
  if (valid.length < 2) return { velocity: null, acceleration: null };

  const velocities: number[] = [];
  for (let i = 1; i < valid.length; i++) {
    const prev = valid[i - 1]!;
    const curr = valid[i]!;
    const dtMin = Math.max(0.5, (curr.tsMs - prev.tsMs) / 60_000);
    if (mode === "relative") {
      if (prev.value <= 0) continue;
      velocities.push((((curr.value - prev.value) / prev.value) * 100) / dtMin);
    } else if (mode === "invertedRank") {
      velocities.push((prev.value - curr.value) / dtMin);
    } else {
      velocities.push((curr.value - prev.value) / dtMin);
    }
  }
  if (velocities.length === 0) return { velocity: null, acceleration: null };

  let emaV = velocities[0]!;
  let prevEmaV = velocities[0]!;
  for (let i = 1; i < velocities.length; i++) {
    prevEmaV = emaV;
    emaV = 0.55 * velocities[i]! + 0.45 * emaV;
  }
  return { velocity: emaV, acceleration: velocities.length >= 2 ? emaV - prevEmaV : null };
}

function classifyChannelStatus(
  v: number | null,
  a: number | null,
  riseBar: number,
  fallBar: number,
): ScannerChannelStatus {
  if (v === null) return "MISSING";
  if (v >= riseBar && a !== null && a > 0) return "ACCELERATING";
  if (v >= riseBar) return "RISING";
  if (v <= fallBar) return "DECELERATING";
  return "FLAT";
}

/**
 * Computes deviation from an incremental-volume-weighted price anchor (approx VWAP).
 * Uses interval volume deltas rather than raw rolling 1h totals so surging volume
 * does not double-count earlier windows and bias the anchor toward recent highs.
 */
export function computeAntiChaseDeviationPct(
  series: SnapshotRecord[],
  currentPrice: number | null,
): number | null {
  if (currentPrice === null || currentPrice <= 0) return null;
  let weightedSum = 0;
  let totalWeight = 0;
  let prevVol: number | null = null;
  for (const s of series) {
    if (s.priceUsd === null || s.priceUsd <= 0) continue;
    const currVol =
      s.volume1hUsd !== null && s.volume1hUsd > 0 ? s.volume1hUsd : null;
    let w = 1;
    if (currVol !== null) {
      if (prevVol !== null) {
        const delta = currVol - prevVol;
        w = delta > 0 ? delta : Math.max(1, currVol * 0.1);
      } else {
        w = Math.max(1, currVol * 0.1);
      }
      prevVol = currVol;
    }
    weightedSum += s.priceUsd * w;
    totalWeight += w;
  }
  if (totalWeight <= 0) return null;
  const anchor = weightedSum / totalWeight;
  return anchor > 0 ? round(((currentPrice - anchor) / anchor) * 100, 2) : null;
}

export function evaluateMomentumChannels(
  sample: RawCandidateSample,
  history: SnapshotRecord[],
): DerivativeSeriesSummary {
  const cfg = getScannerChainConfig(sample.chain);
  const sameSourceHistory = history
    .filter((h) => h.source === sample.source)
    .sort((a, b) => a.sampledAt.getTime() - b.sampledAt.getTime())
    .slice(-12);

  const series: SnapshotRecord[] = [
    ...sameSourceHistory,
    {
      id: "current",
      source: sample.source,
      priceUsd: sample.priceUsd,
      liquidityUsd: sample.liquidityUsd,
      marketCapUsd: sample.marketCapUsd,
      volume1hUsd: sample.volume1hUsd,
      change1hPercent: sample.change1hPercent,
      holders: sample.holders,
      buys1h: sample.buys1h,
      sells1h: sample.sells1h,
      smartWalletBuys: sample.smartWalletBuys,
      smartWalletSells: sample.smartWalletSells,
      smartWalletNetUsd: sample.smartWalletNetUsd,
      top10HolderPercent: sample.top10HolderPercent,
      launchpadProgress: sample.launchpadProgress,
      rankPosition: sample.rankPosition,
      sampledAt: sample.sampledAt,
    },
  ];

  const degradedReasons: string[] = [];
  if (series.length < 2) degradedReasons.push("SNAPSHOT_WARMING_UP_NO_VELOCITY");
  else if (series.length < 3) degradedReasons.push("SNAPSHOT_WARMING_UP_NO_ACCELERATION");
  degradedReasons.push("SOCIAL_SOURCE_DEFERRED_PROXY_ATTENTION");

  const antiChaseDeviationPct = computeAntiChaseDeviationPct(series, sample.priceUsd);

  const volD = computeSeriesDerivatives(
    series.map((s) => ({ value: s.volume1hUsd, tsMs: s.sampledAt.getTime() })),
    "relative",
  );
  const buyRatio =
    sample.buys1h !== null && sample.sells1h !== null && sample.buys1h + sample.sells1h > 0
      ? sample.buys1h / (sample.buys1h + sample.sells1h)
      : null;
  const capitalScore =
    volD.velocity === null
      ? null
      : clamp(
          50 + volD.velocity * 6 + (volD.acceleration ?? 0) * 4 + (buyRatio !== null ? (buyRatio - 0.5) * 40 : 0),
          0,
          100,
        );

  const holderD = computeSeriesDerivatives(
    series.map((s) => ({ value: s.holders, tsMs: s.sampledAt.getTime() })),
    "relative",
  );
  const smartBias = sample.smartWalletBuys - sample.smartWalletSells;
  let chipsStatus = classifyChannelStatus(holderD.velocity, holderD.acceleration, 0.25, -0.2);
  if (chipsStatus === "MISSING" && smartBias > 0) chipsStatus = "RISING";
  else if (smartBias >= 2 && chipsStatus === "RISING") chipsStatus = "ACCELERATING";
  else if (smartBias < 0 && sample.smartWalletNetUsd < -200) chipsStatus = "DECELERATING";
  const chipsScore =
    holderD.velocity === null && smartBias === 0
      ? null
      : clamp(50 + (holderD.velocity ?? 0) * 14 + (holderD.acceleration ?? 0) * 8 + smartBias * 12, 0, 100);

  const priceD = computeSeriesDerivatives(
    series.map((s) => ({ value: s.priceUsd, tsMs: s.sampledAt.getTime() })),
    "relative",
  );
  const chasePenalty =
    antiChaseDeviationPct !== null && antiChaseDeviationPct > 18
      ? (antiChaseDeviationPct - 18) * 1.4
      : 0;
  const priceScore =
    priceD.velocity === null
      ? null
      : clamp(50 + priceD.velocity * 10 + (priceD.acceleration ?? 0) * 6 - chasePenalty, 0, 100);

  const rankD = computeSeriesDerivatives(
    series.map((s) => ({ value: s.rankPosition, tsMs: s.sampledAt.getTime() })),
    "invertedRank",
  );
  const buyCntD = computeSeriesDerivatives(
    series.map((s) => ({ value: s.buys1h, tsMs: s.sampledAt.getTime() })),
    "relative",
  );
  const progressD = computeSeriesDerivatives(
    series.map((s) => ({ value: s.launchpadProgress ?? null, tsMs: s.sampledAt.getTime() })),
    "linear",
  );

  const hasRankOrBuys = rankD.velocity !== null || buyCntD.velocity !== null;
  const attVel = hasRankOrBuys
    ? rankD.velocity !== null && buyCntD.velocity !== null
      ? rankD.velocity * 0.6 + buyCntD.velocity * 0.4
      : (rankD.velocity ?? buyCntD.velocity)
    : progressD.velocity;
  const attAcc = hasRankOrBuys
    ? rankD.acceleration !== null && buyCntD.acceleration !== null
      ? rankD.acceleration * 0.6 + buyCntD.acceleration * 0.4
      : (rankD.acceleration ?? buyCntD.acceleration)
    : progressD.acceleration;
  const attentionScore =
    attVel === null ? null : clamp(50 + attVel * 8 + (attAcc ?? 0) * 5, 0, 100);

  const rawCapitalStatus = classifyChannelStatus(
    volD.velocity,
    volD.acceleration,
    cfg.capitalRiseBar,
    cfg.capitalFallBar,
  );
  // Sell-side dumping (buyRatio < 45%) must never count as positive capital inflow.
  const capitalStatus: ScannerChannelStatus =
    buyRatio !== null && buyRatio < 0.4
      ? rawCapitalStatus === "MISSING"
        ? "MISSING"
        : "DECELERATING"
      : buyRatio !== null && buyRatio < 0.45 && (rawCapitalStatus === "RISING" || rawCapitalStatus === "ACCELERATING")
        ? "FLAT"
        : rawCapitalStatus;

  const momentum: ScannerMomentumChannel[] = [
    {
      channel: "capital",
      status: capitalStatus,
      score: round(capitalScore, 1),
      velocity: round(volD.velocity, 3),
      acceleration: round(volD.acceleration, 3),
      summary:
        volD.velocity === null
          ? "快照积累中，待形成资金速率"
          : `1h量增速 ${fmtSigned(volD.velocity)}%/m${buyRatio !== null ? ` · 买盘占比 ${(buyRatio * 100).toFixed(0)}%` : ""}`,
    },
    {
      channel: "chips",
      status: chipsStatus,
      score: round(chipsScore, 1),
      velocity: round(holderD.velocity, 3),
      acceleration: round(holderD.acceleration, 3),
      summary:
        smartBias !== 0
          ? `追踪钱包 1h 买${sample.smartWalletBuys}/卖${sample.smartWalletSells}${holderD.velocity !== null ? ` · 持有人 ${fmtSigned(holderD.velocity)}%/m` : ""}`
          : holderD.velocity === null
            ? "快照积累中，待形成筹码变化率"
            : `持有人增速 ${fmtSigned(holderD.velocity)}%/m`,
    },
    {
      channel: "price",
      status: classifyChannelStatus(
        priceD.velocity,
        priceD.acceleration,
        cfg.priceRiseBar,
        cfg.priceFallBar,
      ),
      score: round(priceScore, 1),
      velocity: round(priceD.velocity, 3),
      acceleration: round(priceD.acceleration, 3),
      summary:
        priceD.velocity === null
          ? "快照积累中，待形成价格斜率"
          : `价格斜率 ${fmtSigned(priceD.velocity)}%/m${antiChaseDeviationPct !== null ? ` · 锚点偏离 ${fmtSigned(antiChaseDeviationPct, 1)}%` : ""}`,
    },
    {
      channel: "attention",
      status: classifyChannelStatus(attVel, attAcc, 0.3, -0.3),
      score: round(attentionScore, 1),
      velocity: round(attVel, 3),
      acceleration: round(attAcc, 3),
      summary:
        attVel === null
          ? "代理注意力待连续采样（社媒源未启用）"
          : hasRankOrBuys
            ? `代理热度斜率 ${fmtSigned(attVel)}/m（榜单与买盘代理）`
            : `内盘进度斜率 ${fmtSigned(attVel)}%/m（发射进度代理）`,
    },
  ];

  return { sameSourceCount: series.length, antiChaseDeviationPct, momentum, degradedReasons };
}
