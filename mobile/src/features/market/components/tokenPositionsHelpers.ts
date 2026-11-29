import type { MarketTokenPositions, TrackedTokenPosition } from '@snk/contracts';
import { adaptiveDecimal, compactUsd } from '@/utils/format';

export interface LivePositionView {
  items: TrackedTokenPosition[];
  totalHoldingUsd: number | null;
  totalPnlUsd: number | null;
  totalPnlPercent: number | null;
}

export function resolveLivePositions(
  data: MarketTokenPositions,
  livePriceUsd?: string | null,
): LivePositionView {
  const liveNum = livePriceUsd ? Number(livePriceUsd) : NaN;
  const price = Number.isFinite(liveNum) && liveNum > 0 ? liveNum : data.currentPriceUsd;

  let totalHoldingUsdSum = 0;
  let hasAnyHoldingUsd = false;
  let pnlHoldingSum = 0;
  let pnlSellSum = 0;
  let pnlBuySum = 0;

  const items = data.items.map((item) => {
    const qtyRaw = Number(item.holdingTokens);
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 0;
    const holdingUsd = price !== null ? qty * price : item.holdingUsd;
    let pnlUsd = item.pnlUsd;
    let pnlPercent = item.pnlPercent;

    if (item.totalBuyUsd > 0 && (qty === 0 || holdingUsd !== null)) {
      const currentVal = qty === 0 ? 0 : (holdingUsd ?? 0);
      pnlUsd = item.totalSellUsd + currentVal - item.totalBuyUsd;
      pnlPercent = (pnlUsd / item.totalBuyUsd) * 100;
      pnlHoldingSum += currentVal;
      pnlSellSum += item.totalSellUsd;
      pnlBuySum += item.totalBuyUsd;
    }

    if (holdingUsd !== null) {
      totalHoldingUsdSum += holdingUsd;
      hasAnyHoldingUsd = true;
    }

    return { ...item, holdingUsd, pnlUsd, pnlPercent };
  });

  const totalPnlUsd = pnlBuySum > 0 ? pnlSellSum + pnlHoldingSum - pnlBuySum : null;
  const totalPnlPercent =
    totalPnlUsd !== null && pnlBuySum > 0 ? (totalPnlUsd / pnlBuySum) * 100 : null;

  return {
    items,
    totalHoldingUsd: hasAnyHoldingUsd ? totalHoldingUsdSum : null,
    totalPnlUsd,
    totalPnlPercent,
  };
}

export function formatCompactQty(raw: string): string {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return adaptiveDecimal(raw);
}

export function formatPositionUsd(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs === 0) return '$0';
  if (abs >= 1_000) return compactUsd(val);
  if (abs >= 0.01) return `${sign}$${abs.toFixed(2).replace(/\.00$/, '')}`;
  return `${sign}$${abs.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}`;
}

export function signedCompactUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  if (Math.abs(val) < 0.005) return '$0';
  const base = formatPositionUsd(Math.abs(val));
  return val > 0 ? `+${base}` : `-${base}`;
}

export function formatPnlPercent(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2).replace(/\.00$/, '')}%`;
}
