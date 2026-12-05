import type {
  PaperAnalyticsResponse,
  PaperChain,
  PaperEntrySource,
  PaperEquityPoint,
  PaperExitAttributionRow,
  PaperPositionItem,
  PaperSourceAttributionRow,
  PaperTradeItem,
} from "../../../../packages/contracts/src/paper";

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function meanOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  return round2(values.reduce((a, b) => a + b, 0) / values.length);
}

export function computeMaxDrawdownPct(
  curve: PaperEquityPoint[],
  initialBalanceUsd: number,
): number {
  let peak = initialBalanceUsd > 0 ? initialBalanceUsd : 0;
  let maxDd = 0;
  for (const pt of curve) {
    if (pt.totalEquityUsd > peak) peak = pt.totalEquityUsd;
    if (peak > 0) {
      const dd = ((peak - pt.totalEquityUsd) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
    }
  }
  return round2(maxDd);
}

export function computeProfitFactor(pnls: number[]): number | null {
  if (pnls.length === 0) return null;
  const grossProfit = pnls.filter((v) => v > 0).reduce((a, b) => a + b, 0);
  const grossLoss = Math.abs(
    pnls.filter((v) => v < 0).reduce((a, b) => a + b, 0),
  );
  if (grossLoss === 0) return grossProfit > 0 ? 99.99 : null;
  return round2(grossProfit / grossLoss);
}

export function computeTotalFrictionUsd(trades: PaperTradeItem[]): number {
  return round2(
    trades.reduce((acc, t) => acc + t.feeUsd + t.slippageUsd + t.gasUsd, 0),
  );
}

export function buildPaperAnalytics(input: {
  chain: PaperChain;
  windowDays: number;
  initialBalanceUsd: number;
  closedPositions: PaperPositionItem[];
  trades: PaperTradeItem[];
  equityCurve: PaperEquityPoint[];
  now?: Date;
}): PaperAnalyticsResponse {
  const {
    chain,
    windowDays,
    initialBalanceUsd,
    closedPositions,
    trades,
    equityCurve,
    now = new Date(),
  } = input;

  const pnls = closedPositions.map((p) => p.realizedPnlUsd);
  const wins = pnls.filter((v) => v > 0);
  const losses = pnls.filter((v) => v < 0);
  const closedCount = closedPositions.length;

  const holdMinutes = closedPositions
    .filter((p) => p.closedAt !== null)
    .map((p) =>
      Math.max(
        0,
        (Date.parse(p.closedAt!) - Date.parse(p.openedAt)) / 60_000,
      ),
    );

  const sources: PaperEntrySource[] = ["FUSION", "SCANNER", "RADAR"];
  const bySource: PaperSourceAttributionRow[] = sources.map((source) => {
    const bucket = closedPositions.filter((p) => p.entrySource === source);
    const bucketWins = bucket.filter((p) => p.realizedPnlUsd > 0).length;
    const totalPnlUsd = round2(
      bucket.reduce((acc, p) => acc + p.realizedPnlUsd, 0),
    );
    const pcts = bucket
      .filter((p) => p.costUsd > 0)
      .map((p) => (p.realizedPnlUsd / p.costUsd) * 100);
    return {
      source,
      closedCount: bucket.length,
      winCount: bucketWins,
      winRatePct:
        bucket.length > 0 ? round2((bucketWins / bucket.length) * 100) : null,
      totalPnlUsd,
      avgPnlPct: meanOrNull(pcts),
    };
  });

  const exitMap = new Map<string, { count: number; totalPnlUsd: number }>();
  for (const pos of closedPositions) {
    const reason = pos.exitReason ?? "UNKNOWN";
    const cur = exitMap.get(reason) ?? { count: 0, totalPnlUsd: 0 };
    cur.count += 1;
    cur.totalPnlUsd += pos.realizedPnlUsd;
    exitMap.set(reason, cur);
  }
  const byExitReason: PaperExitAttributionRow[] = [...exitMap.entries()]
    .map(([reason, row]) => ({
      reason,
      count: row.count,
      totalPnlUsd: round2(row.totalPnlUsd),
    }))
    .sort((a, b) => b.count - a.count);

  return {
    chain,
    windowDays,
    generatedAt: now.toISOString(),
    closedCount,
    winCount: wins.length,
    lossCount: losses.length,
    winRatePct:
      closedCount > 0 ? round2((wins.length / closedCount) * 100) : null,
    profitFactor: computeProfitFactor(pnls),
    totalRealizedPnlUsd: round2(pnls.reduce((a, b) => a + b, 0)),
    avgWinUsd: meanOrNull(wins),
    avgLossUsd: meanOrNull(losses),
    bestTradePnlUsd: pnls.length > 0 ? round2(Math.max(...pnls)) : null,
    worstTradePnlUsd: pnls.length > 0 ? round2(Math.min(...pnls)) : null,
    avgHoldMinutes: meanOrNull(holdMinutes),
    totalFrictionUsd: computeTotalFrictionUsd(trades),
    maxDrawdownPct: computeMaxDrawdownPct(equityCurve, initialBalanceUsd),
    bySource,
    byExitReason,
    equityCurve,
  };
}
