import type { KlineMark } from '@snk/contracts';
import type { ChartMark } from '@snk-tradingview-lib/datafeed';
import { compactUsd, shortAddress, usd } from '@/utils/format';
import { buildKlineAvatarProxyUrl } from '../api/marketApi';

export interface KlineMarkVisibility {
  showKol: boolean;
  showMigration: boolean;
}

export interface KlineMarksSummary {
  kolCount: number;
  hasMigration: boolean;
}

export interface BuiltTradingViewMarks {
  tvMarks: ChartMark[];
  lookupById: Map<string, KlineMark[]>;
  summary: KlineMarksSummary;
}

/** Rich TradingView v28.3 Bar Mark payload passed straight through UDF datafeed. */
interface RichTvBarMark extends Omit<ChartMark, 'color'> {
  color: { border: string; background: string };
  labelFontColor: string;
  borderWidth: number;
  hoveredBorderWidth: number;
  imageUrl?: string;
  showLabelWhenImageLoaded?: boolean;
}

const MAX_KOL_MARKS_PER_BAR = 3;

export function resolutionToSeconds(resolution: string): number {
  const norm = resolution.trim().toUpperCase();
  if (norm === '30S') return 30;
  if (norm === '1') return 60;
  if (norm === '5') return 300;
  if (norm === '15') return 900;
  if (norm === '60' || norm === '1H') return 3600;
  if (norm === '240' || norm === '4H') return 14400;
  if (norm === '1D' || norm === 'D') return 86400;
  return 60;
}

export function alignTimeToResolution(timeSec: number, resolution: string): number {
  const step = resolutionToSeconds(resolution);
  return Math.floor(timeSec / step) * step;
}

/** TradingView requires Mark.time to match an actual bar timestamp. If a low-volume
 * candle slot is missing, snap to the nearest rendered bar within one resolution step.
 */
function snapToBarTime(
  timeSec: number,
  resolution: string,
  knownBarTimes?: number[],
): number {
  const aligned = alignTimeToResolution(timeSec, resolution);
  if (!knownBarTimes || knownBarTimes.length === 0) return aligned;
  let best = aligned;
  let bestDist = Infinity;
  const maxSnap = Math.max(resolutionToSeconds(resolution) * 2, 120);
  for (const barTime of knownBarTimes) {
    if (barTime === aligned) return aligned;
    const dist = Math.abs(barTime - timeSec);
    if (dist < bestDist) {
      bestDist = dist;
      best = barTime;
    }
  }
  return bestDist <= maxSnap ? best : aligned;
}

function kolDisplayName(mark: KlineMark): string {
  const label = mark.wallet?.label?.trim();
  if (label) return label;
  if (mark.wallet?.twitterUsername) return `@${mark.wallet.twitterUsername}`;
  return mark.wallet?.address ? shortAddress(mark.wallet.address) : 'KOL';
}

function formatKolTooltip(mark: KlineMark): string {
  const side = mark.kind === 'KOL_SELL' ? 'Sell' : 'Buy';
  const name = kolDisplayName(mark);
  const parts = [`${name} · ${side}`];
  if (mark.valueUsd) parts.push(usd(mark.valueUsd));
  if (mark.quoteAmountUi && mark.quoteTokenSymbol) {
    const num = Number(mark.quoteAmountUi);
    const formatted = Number.isFinite(num) ? num.toFixed(num < 1 ? 4 : 2) : mark.quoteAmountUi;
    parts.push(`${formatted} ${mark.quoteTokenSymbol}`);
  }
  return parts.join(' · ');
}

function formatMigrationTooltip(mark: KlineMark): string {
  const parts = ['Migrated (M)'];
  if (mark.launchpadPlatform) parts.push(mark.launchpadPlatform);
  if (mark.migrationMarketCapUsd != null) {
    parts.push(`MCap ${compactUsd(mark.migrationMarketCapUsd)}`);
  }
  return parts.join(' · ');
}

function makeKolBarMark(mark: KlineMark, alignedTime: number): RichTvBarMark {
  const isBuy = mark.kind === 'KOL_BUY';
  const imageUrl = buildKlineAvatarProxyUrl(mark.wallet?.avatarUrl);
  return {
    id: mark.id,
    time: alignedTime,
    color: isBuy
      ? { border: '#34d399', background: '#064e3b' }
      : { border: '#f87171', background: '#7f1d1d' },
    label: isBuy ? 'B' : 'S',
    labelFontColor: '#ffffff',
    text: formatKolTooltip(mark),
    minSize: 18,
    borderWidth: 2,
    hoveredBorderWidth: 3,
    ...(imageUrl ? { imageUrl, showLabelWhenImageLoaded: false } : {}),
  };
}

function makeMigrationBarMark(mark: KlineMark, alignedTime: number): RichTvBarMark {
  return {
    id: mark.id,
    time: alignedTime,
    color: { border: '#ddb7ff', background: '#490080' },
    label: 'M',
    labelFontColor: '#ffffff',
    text: formatMigrationTooltip(mark),
    minSize: 18,
    borderWidth: 2,
    hoveredBorderWidth: 3,
  };
}

export function buildTradingViewMarks(
  rawMarks: KlineMark[],
  resolution: string,
  visibility: KlineMarkVisibility,
  knownBarTimes?: number[],
): BuiltTradingViewMarks {
  const kolMarks = rawMarks.filter((m) => m.kind === 'KOL_BUY' || m.kind === 'KOL_SELL');
  const migrationMarks = rawMarks.filter((m) => m.kind === 'MIGRATED');

  const summary: KlineMarksSummary = {
    kolCount: kolMarks.length,
    hasMigration: migrationMarks.length > 0,
  };

  const tvMarks: ChartMark[] = [];
  const lookupById = new Map<string, KlineMark[]>();

  if (visibility.showMigration) {
    for (const mark of migrationMarks) {
      const aligned = snapToBarTime(mark.time, resolution, knownBarTimes);
      const rich = makeMigrationBarMark(mark, aligned);
      tvMarks.push(rich as unknown as ChartMark);
      lookupById.set(String(rich.id), [mark]);
    }
  }

  if (visibility.showKol) {
    const byBar = new Map<number, KlineMark[]>();
    for (const mark of kolMarks) {
      const aligned = snapToBarTime(mark.time, resolution, knownBarTimes);
      const list = byBar.get(aligned) ?? [];
      list.push(mark);
      byBar.set(aligned, list);
    }

    for (const [alignedTime, list] of byBar.entries()) {
      const visible = list.slice(0, MAX_KOL_MARKS_PER_BAR);
      const overflow = list.slice(MAX_KOL_MARKS_PER_BAR);

      for (const mark of visible) {
        const rich = makeKolBarMark(mark, alignedTime);
        tvMarks.push(rich as unknown as ChartMark);
        lookupById.set(String(rich.id), [mark]);
      }

      if (overflow.length > 0) {
        const overflowId = `kol-more:${alignedTime}`;
        const hasBuy = overflow.some((m) => m.kind === 'KOL_BUY');
        const hasSell = overflow.some((m) => m.kind === 'KOL_SELL');
        const rich: RichTvBarMark = {
          id: overflowId,
          time: alignedTime,
          color:
            hasBuy && !hasSell
              ? { border: '#34d399', background: '#1b1b24' }
              : !hasBuy && hasSell
                ? { border: '#f87171', background: '#1b1b24' }
                : { border: '#c0c1ff', background: '#1b1b24' },
          label: `+${overflow.length}`,
          labelFontColor: '#e4e1ee',
          text: overflow.map(formatKolTooltip).join('\n'),
          minSize: 22,
          borderWidth: 2,
          hoveredBorderWidth: 3,
        };
        tvMarks.push(rich as unknown as ChartMark);
        lookupById.set(overflowId, overflow);
      }
    }
  }

  return { tvMarks, lookupById, summary };
}
