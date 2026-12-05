import type {
  CandleResolution,
  KlineMark,
  KlineSource,
  MarketCandle,
  MarketChain,
  MarketTokenOverview,
} from '@snk/contracts';
import {
  createUdfCompatibleDatafeed,
  type DatafeedBar,
  type MarketDataAdapter,
} from '@snk-tradingview-lib/datafeed';
import { marketApi } from '../api/marketApi';
import {
  buildTradingViewMarks,
  type KlineMarksSummary,
  type KlineMarkVisibility,
} from './klineMarks';

export type TvInterval = '30S' | '1' | '5' | '15' | '60' | '240' | '1D';

export const TV_INTERVAL_OPTIONS: readonly {
  tv: TvInterval;
  resolution: CandleResolution;
  label: string;
}[] = [
  { tv: '30S', resolution: '30s', label: '30s' },
  { tv: '1', resolution: '1m', label: '1m' },
  { tv: '5', resolution: '5m', label: '5m' },
  { tv: '15', resolution: '15m', label: '15m' },
  { tv: '60', resolution: '1h', label: '1H' },
  { tv: '240', resolution: '4h', label: '4H' },
  { tv: '1D', resolution: '1d', label: '1D' },
];

const SUPPORTED_RESOLUTIONS: string[] = TV_INTERVAL_OPTIONS.map((item) => item.tv);
const MIN_UNIX_SEC = 1_577_836_800; // 2020-01-01T00:00:00Z

export function mapTvResolutionToGmgn(resolution: string): CandleResolution {
  const normalized = resolution.trim().toUpperCase();
  if (normalized === '30S') return '30s';
  if (normalized === '1') return '1m';
  if (normalized === '5') return '5m';
  if (normalized === '15') return '15m';
  if (normalized === '60' || normalized === '1H') return '1h';
  if (normalized === '240' || normalized === '4H') return '4h';
  if (normalized === '1D' || normalized === 'D') return '1d';
  return '15m';
}

function pollIntervalMs(resolution: CandleResolution): number {
  if (resolution === '30s' || resolution === '1m') return 15_000;
  if (resolution === '5m' || resolution === '15m') return 30_000;
  return 60_000;
}

export function encodeMarketTvSymbol(chain: MarketChain, address: string): string {
  return `${chain}:${address}`;
}

export function computeTokenPriceScale(priceUsd: string | number | null | undefined): number {
  const numeric = typeof priceUsd === 'number' ? priceUsd : Number(priceUsd);
  if (!Number.isFinite(numeric) || numeric <= 0) return 100_000_000;
  if (numeric >= 1000) return 100;
  if (numeric >= 1) return 10_000;
  if (numeric >= 0.01) return 1_000_000;
  if (numeric >= 0.0001) return 100_000_000;
  return 1_000_000_000;
}

function toDatafeedBar(candle: MarketCandle): DatafeedBar {
  return {
    time: candle.time * 1000,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volumeUsd ?? 0,
  };
}

export interface MarketDatafeedMeta {
  symbolLabel: string;
  platform?: string | null;
  priceUsd?: string | null;
}

export interface MarketDatafeedOptions {
  chain: MarketChain;
  address: string;
  symbolLabel: string;
  platform?: string | null;
  priceUsd?: string | null;
  /** Optional initial interval to prefetch immediately in parallel with TradingView iframe boot. */
  initialInterval?: TvInterval;
  /** When set, skips automatic pre-ready backfill rounds once firstDataRequest already loaded >= N bars. */
  skipPreReadyBackfillMinBars?: number;
  isChartReady?: () => boolean;
  isActive?: () => boolean;
  getPrefetchedKline?: (res: CandleResolution) => Promise<Awaited<ReturnType<typeof marketApi.kline>>> | null;
  getMeta?: () => MarketDatafeedMeta;
  getMarkVisibility?: () => KlineMarkVisibility;
  onMarksResolved?: (lookup: Map<string, KlineMark[]>, summary: KlineMarksSummary) => void;
  onTokenOverview?: (overview: MarketTokenOverview | null) => void;
  onSourceResolved?: (source: KlineSource) => void;
  onBarsCached?: (gmgnRes: CandleResolution, bars: DatafeedBar[]) => void;
  onDataError?: (error: unknown) => void;
  onDataLoaded?: (latestBar: DatafeedBar | null) => void;
}

export function createMarketDatafeedSession(options: MarketDatafeedOptions) {
  let meta: MarketDatafeedMeta = {
    symbolLabel: options.symbolLabel,
    platform: options.platform,
    priceUsd: options.priceUsd,
  };
  let visibility: KlineMarkVisibility = { showKol: true, showMigration: true };
  let chartReady = false;
  let active = true;
  let lookup = new Map<string, KlineMark[]>();
  const barsByRes = new Map<string, Map<number, DatafeedBar>>();
  const prefetchedByRes = new Map<
    CandleResolution,
    Promise<Awaited<ReturnType<typeof marketApi.kline>>>
  >();

  const startPrefetch = (interval: TvInterval) => {
    if (process.env.NODE_ENV === 'test') return;
    const gmgnRes = mapTvResolutionToGmgn(interval);
    if (prefetchedByRes.has(gmgnRes)) return;
    const req = marketApi.kline(options.chain, options.address, gmgnRes);
    // Attach silent catch so an unconsumed prefetch never triggers unhandledrejection.
    req.catch(() => undefined);
    prefetchedByRes.set(gmgnRes, req);
  };

  if (options.initialInterval) {
    startPrefetch(options.initialInterval);
  }

  const datafeed = createMarketDatafeed({
    ...options,
    isChartReady: () => options.isChartReady?.() ?? chartReady,
    isActive: () => options.isActive?.() ?? active,
    getPrefetchedKline: (res) => {
      const existing = prefetchedByRes.get(res) ?? null;
      if (existing) prefetchedByRes.delete(res);
      return existing;
    },
    getMeta: () => options.getMeta?.() ?? meta,
    getMarkVisibility: () => options.getMarkVisibility?.() ?? visibility,
    onMarksResolved: (nextLookup, summary) => {
      lookup = nextLookup;
      options.onMarksResolved?.(nextLookup, summary);
    },
    onBarsCached: (gmgnRes, bars) => {
      const bucket = barsByRes.get(gmgnRes) ?? new Map<number, DatafeedBar>();
      for (const bar of bars) bucket.set(Math.floor(bar.time / 1000), bar);
      barsByRes.set(gmgnRes, bucket);
    },
  });

  return {
    datafeed,
    prefetch: startPrefetch,
    markChartReady() {
      chartReady = true;
    },
    setActive(next: boolean) {
      active = next;
    },
    updateMeta(next: Partial<MarketDatafeedMeta>) {
      meta = { ...meta, ...next };
    },
    setVisibility(next: KlineMarkVisibility) {
      visibility = next;
    },
    getMarksById(markId: string | number): KlineMark[] | undefined {
      return lookup.get(String(markId));
    },
    getBarAtTime(resolution: string, timeSec: number): DatafeedBar | undefined {
      const gmgnRes = mapTvResolutionToGmgn(resolution);
      const bucket = barsByRes.get(gmgnRes);
      if (!bucket) return undefined;
      return bucket.get(Math.floor(timeSec));
    },
  };
}

export function createMarketDatafeed(options: MarketDatafeedOptions) {
  const {
    chain,
    address,
    symbolLabel,
    platform,
    priceUsd,
    skipPreReadyBackfillMinBars,
    isChartReady,
    isActive,
    getPrefetchedKline,
    getMeta,
    getMarkVisibility,
    onMarksResolved,
    onTokenOverview,
    onSourceResolved,
    onBarsCached,
    onDataError,
    onDataLoaded,
  } = options;
  const tvSymbol = encodeMarketTvSymbol(chain, address);
  const chainTag = chain === 'solana' ? 'SOL' : 'BSC';

  const knownBarTimesByRes = new Map<string, number[]>();
  const exhaustedBeforeByRes = new Map<string, number>();
  // Lock each resolution's chart series to a single provider so GMGN and
  // GeckoTerminal candles are never mixed into the same TradingView chart.
  const activeSourceByRes = new Map<string, KlineSource>();

  const adapter: MarketDataAdapter = {
    getConfiguration: () => ({
      supported_resolutions: SUPPORTED_RESOLUTIONS,
      supports_time: false,
      supports_search: false,
      supports_marks: true,
      supports_timescale_marks: false,
    }),

    async getSymbolInfo(symbolName: string) {
      const liveMeta = getMeta?.();
      const effectiveSymbol = liveMeta?.symbolLabel ?? symbolLabel;
      const effectivePlatform = liveMeta?.platform ?? platform;
      const effectivePrice = liveMeta?.priceUsd ?? priceUsd;
      return {
        name: symbolName || tvSymbol,
        ticker: tvSymbol,
        description: `${effectiveSymbol} / USD (${chainTag})`,
        exchange: effectivePlatform || `${chainTag} DEX`,
        listed_exchange: chainTag,
        session: '24x7',
        timezone: 'Asia/Shanghai',
        minmov: 1,
        pricescale: computeTokenPriceScale(effectivePrice),
        has_intraday: true,
        has_seconds: true,
        has_daily: true,
        has_weekly_and_monthly: false,
        volume_precision: 2,
        supported_resolutions: SUPPORTED_RESOLUTIONS,
        format: 'price',
        type: 'crypto',
      };
    },

    async getBars({ resolution, from, to, firstDataRequest }) {
      const gmgnRes = mapTvResolutionToGmgn(resolution);
      const safeTo = Math.max(MIN_UNIX_SEC + 60, Math.floor(to));

      // Prevent TradingView from repeatedly requesting older chunks before token birth.
      if (!firstDataRequest) {
        const exhaustedBefore = exhaustedBeforeByRes.get(gmgnRes);
        if (exhaustedBefore !== undefined && safeTo <= exhaustedBefore) {
          return { bars: [], noData: true };
        }
      }

      try {
        const lockedSource = firstDataRequest ? undefined : activeSourceByRes.get(gmgnRes);
        const range = firstDataRequest
          ? undefined
          : {
              from: Math.max(MIN_UNIX_SEC, Math.floor(from)),
              to: safeTo,
              ...(lockedSource ? { source: lockedSource } : {}),
            };
        const prefetched = firstDataRequest ? getPrefetchedKline?.(gmgnRes) : null;
        const response = await (prefetched ?? marketApi.kline(chain, address, gmgnRes, range));
        if (firstDataRequest && response.source) {
          activeSourceByRes.set(gmgnRes, response.source);
          onSourceResolved?.(response.source);
        } else if (lockedSource && response.source !== lockedSource) {
          // Refuse to inject bars from a different provider into an active series.
          return { bars: [], noData: true };
        }
        const mapped = response.candles.map(toDatafeedBar);
        const bars = firstDataRequest
          ? mapped
          : mapped.filter((bar) => bar.time < safeTo * 1000);
        if (bars.length > 0) {
          onBarsCached?.(gmgnRes, bars);
          const existing = knownBarTimesByRes.get(gmgnRes) ?? [];
          const merged = new Set<number>(existing);
          for (const bar of bars) merged.add(Math.floor(bar.time / 1000));
          knownBarTimesByRes.set(
            gmgnRes,
            [...merged].sort((a, b) => a - b),
          );
        } else if (!firstDataRequest) {
          exhaustedBeforeByRes.set(gmgnRes, safeTo);
        }
        onDataError?.(null);
        if (firstDataRequest) {
          onDataLoaded?.(bars.at(-1) ?? null);
        }
        return { bars, noData: bars.length === 0 };
      } catch (error) {
        // Keep the rendered chart intact if a background historical backfill fails.
        if (!firstDataRequest && (knownBarTimesByRes.get(gmgnRes)?.length ?? 0) > 0) {
          return { bars: [], noData: true };
        }
        onDataError?.(error);
        throw error;
      }
    },

    subscribeBars({ resolution }, { onBar }) {
      if (process.env.NODE_ENV === 'test') return () => undefined;
      const gmgnRes = mapTvResolutionToGmgn(resolution);
      let disposed = false;
      let lastBarTime = 0;

      const poll = async () => {
        if (disposed || (isActive && !isActive())) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        try {
          const lockedSource = activeSourceByRes.get(gmgnRes);
          const response = await marketApi.kline(
            chain,
            address,
            gmgnRes,
            lockedSource ? { source: lockedSource } : undefined,
          );
          if (disposed) return;
          if (lockedSource && response.source !== lockedSource) return;
          if (!lockedSource && response.source) {
            activeSourceByRes.set(gmgnRes, response.source);
            onSourceResolved?.(response.source);
          }
          const latest = response.candles.at(-1);
          if (!latest) return;
          const bar = toDatafeedBar(latest);
          if (bar.time >= lastBarTime) {
            lastBarTime = bar.time;
            onBarsCached?.(gmgnRes, [bar]);
            onBar(bar);
            onDataLoaded?.(bar);
          }
        } catch {
          // Keep existing chart intact during transient background polling errors.
        }
      };

      const timer = setInterval(() => {
        void poll();
      }, pollIntervalMs(gmgnRes));

      return () => {
        disposed = true;
        clearInterval(timer);
      };
    },
  };

  const datafeed = createUdfCompatibleDatafeed(adapter);

  // Short-circuit pre-ready automatic backfill cascades BEFORE createUdfCompatibleDatafeed
  // so its internal historyState.exhausted flag is never poisoned for later pan-left loads.
  if (skipPreReadyBackfillMinBars !== undefined && isChartReady) {
    const baseGetBars = datafeed.getBars.bind(datafeed);
    datafeed.getBars = async (symbolInfo, resolution, periodParams, onResult, onError) => {
      if (!periodParams.firstDataRequest && !isChartReady()) {
        const gmgnRes = mapTvResolutionToGmgn(resolution);
        const loadedCount = knownBarTimesByRes.get(gmgnRes)?.length ?? 0;
        if (loadedCount >= skipPreReadyBackfillMinBars) {
          onResult([], { noData: true });
          return;
        }
      }
      return baseGetBars(symbolInfo, resolution, periodParams, onResult, onError);
    };
  }

  // Override getMarks directly with TradingView v28.3's exact 5-arg signature.
  (
    datafeed as unknown as {
      getMarks: (
        symbolInfo: { name: string },
        from: number,
        to: number,
        onDataCallback: (marks: unknown[]) => void,
        resolution: string,
      ) => void;
    }
  ).getMarks = (_symbolInfo, from, to, onDataCallback, resolution) => {
    const safeResolution = typeof resolution === 'string' && resolution ? resolution : '1';
    const gmgnRes = mapTvResolutionToGmgn(safeResolution);
    const visibility = getMarkVisibility?.() ?? { showKol: true, showMigration: true };
    const safeFrom = Math.max(MIN_UNIX_SEC, Math.floor(from));
    const safeTo = Math.max(safeFrom + 60, Math.floor(to));

    void marketApi
      .klineMarks(chain, address, { from: safeFrom, to: safeTo })
      .then((res) => {
        const built = buildTradingViewMarks(
          res.marks,
          safeResolution,
          visibility,
          knownBarTimesByRes.get(gmgnRes),
        );
        onMarksResolved?.(built.lookupById, built.summary);
        if (res.tokenOverview) onTokenOverview?.(res.tokenOverview);
        onDataCallback(built.tvMarks);
      })
      .catch(() => {
        onDataCallback([]);
      });
  };

  return datafeed;
}
