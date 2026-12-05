import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { KlineMark, KlineSource, MarketChain, MarketTokenOverview } from '@snk/contracts';
import type { ChartController } from '@snk-tradingview-lib/core';
import type { DatafeedBar } from '@snk-tradingview-lib/datafeed';
import { TradingViewChart } from '@snk-tradingview-lib/react';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { publicAssetPath } from '@/config/publicPath';
import { getErrorMessage } from '@/core/http/apiError';
import { useAppTheme } from '@/theme/useAppTheme';
import {
  createMarketDatafeedSession,
  encodeMarketTvSymbol,
  type TvInterval,
} from '../utils/createMarketDatafeed';
import type { KlineMarksSummary } from '../utils/klineMarks';
import {
  buildTvChartOverrides,
  TokenKlineOhlcBar,
  TV_DISABLED_FEATURES,
} from './TokenKlineOhlcBar';

export interface TokenKlineChartProps {
  chain: MarketChain;
  address: string;
  symbol: string;
  platform?: string | null;
  priceUsd?: string | null;
  interval: TvInterval;
  height?: number;
  active?: boolean;
  showKol?: boolean;
  showMigration?: boolean;
  marksRefreshKey?: number;
  onLatestBar?: (bar: DatafeedBar | null) => void;
  onMarksSummary?: (summary: KlineMarksSummary) => void;
  onTokenOverview?: (overview: MarketTokenOverview | null) => void;
  onSourceResolved?: (source: KlineSource) => void;
  onSelectMarks?: (marks: KlineMark[]) => void;
}

interface TvWidgetMarksApi {
  subscribe?: (event: string, cb: (markId: string | number) => void) => void;
  applyOverrides?: (overrides: Record<string, string | number | boolean>) => void;
}

interface TvActiveChartApi {
  refreshMarks?: () => void;
  crossHairMoved?: () => {
    subscribe?: (ctx: null, cb: (params: { time?: number }) => void) => void;
  };
}

const TV_LIBRARY_PATH = publicAssetPath('/tradingview/charting_library/');

export function TokenKlineChart({
  chain,
  address,
  symbol,
  platform,
  priceUsd,
  interval,
  height = 380,
  active = true,
  showKol = true,
  showMigration = true,
  marksRefreshKey = 0,
  onLatestBar,
  onMarksSummary,
  onTokenOverview,
  onSourceResolved,
  onSelectMarks,
}: TokenKlineChartProps) {
  const { t, i18n } = useTranslation();
  const { colors, isDark, radius } = useAppTheme();
  const [chartReady, setChartReady] = useState(false);
  const [chartError, setChartError] = useState<unknown>(null);
  const [emptyData, setEmptyData] = useState(false);
  const [latestBar, setLatestBar] = useState<DatafeedBar | null>(null);
  const [hoveredBar, setHoveredBar] = useState<DatafeedBar | null>(null);
  const [marksSummary, setMarksSummary] = useState<KlineMarksSummary | null>(null);
  const [tokenOverview, setTokenOverview] = useState<MarketTokenOverview | null>(null);
  const [klineSource, setKlineSource] = useState<KlineSource | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const controllerRef = useRef<ChartController | null>(null);
  const onSelectMarksRef = useRef(onSelectMarks);
  const intervalRef = useRef(interval);

  useEffect(() => {
    onSelectMarksRef.current = onSelectMarks;
  }, [onSelectMarks]);

  useEffect(() => {
    intervalRef.current = interval;
  }, [interval]);

  useEffect(() => {
    if (latestBar) onLatestBar?.(latestBar);
  }, [latestBar, onLatestBar]);

  useEffect(() => {
    if (marksSummary) onMarksSummary?.(marksSummary);
  }, [marksSummary, onMarksSummary]);

  useEffect(() => {
    if (tokenOverview) onTokenOverview?.(tokenOverview);
  }, [tokenOverview, onTokenOverview]);

  useEffect(() => {
    if (klineSource) onSourceResolved?.(klineSource);
  }, [klineSource, onSourceResolved]);

  const tvSymbol = encodeMarketTvSymbol(chain, address);

  const session = useMemo(
    () =>
      createMarketDatafeedSession({
        chain,
        address,
        symbolLabel: symbol,
        platform,
        priceUsd,
        skipPreReadyBackfillMinBars: 1,
        onMarksResolved: (_lookup, summary) => setMarksSummary(summary),
        onTokenOverview: (ov) => setTokenOverview(ov),
        onSourceResolved: (src) => setKlineSource(src),
        onDataError: (err) => setChartError(err),
        onDataLoaded: (bar) => {
          setEmptyData(bar === null);
          setLatestBar(bar);
          setHoveredBar(null);
        },
      }),
    // Recreate datafeed ONLY when token identity or manual retry changes;
    // async metadata (symbol/platform/priceUsd) updates in place without remounting the widget.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chain, address, reloadNonce],
  );

  useEffect(() => {
    session.updateMeta({ symbolLabel: symbol, platform, priceUsd });
  }, [session, symbol, platform, priceUsd]);

  useEffect(() => {
    session.setActive(active);
  }, [session, active]);

  useEffect(() => {
    session.prefetch(intervalRef.current);
    return () => {
      controllerRef.current = null;
    };
  }, [session]);

  useEffect(() => {
    session.setVisibility({ showKol, showMigration });
    if (!chartReady) return;
    try {
      const activeChart = controllerRef.current?.chart?.() as TvActiveChartApi | null | undefined;
      activeChart?.refreshMarks?.();
    } catch {
      // Ignore if chart controller was destroyed during unmount/remount.
    }
  }, [session, chartReady, showKol, showMigration, marksRefreshKey]);

  const overrides = useMemo(() => buildTvChartOverrides(isDark), [isDark]);

  const loadingScreen = useMemo(
    () => ({
      backgroundColor: isDark ? '#13121c' : '#ffffff',
      foregroundColor: colors.primary,
    }),
    [isDark, colors.primary],
  );

  const handleReady = (controller: ChartController) => {
    controllerRef.current = controller;
    session.markChartReady();
    setChartReady(true);
    try {
      const widget = controller.widget as unknown as TvWidgetMarksApi;
      widget.applyOverrides?.(overrides);
      widget.subscribe?.('onMarkClick', (markId) => {
        const matched = session.getMarksById(markId);
        if (matched && matched.length > 0) onSelectMarksRef.current?.(matched);
      });
      const activeChart = controller.chart?.() as TvActiveChartApi | null | undefined;
      activeChart?.crossHairMoved?.()?.subscribe?.(null, ({ time }) => {
        if (typeof time === 'number') {
          const matched = session.getBarAtTime(intervalRef.current, time);
          if (matched) setHoveredBar(matched);
        }
      });
    } catch {
      // Ignore if widget already disposed.
    }
  };

  const displayBar = hoveredBar ?? latestBar;

  return (
    <View
      testID="token-kline-chart"
      style={[
        styles.wrapper,
        {
          backgroundColor: colors.surfaceLowest,
          borderColor: colors.hairline,
          borderRadius: radius.lg,
        },
      ]}
    >
      <TokenKlineOhlcBar bar={displayBar} />

      <View style={[styles.canvasWrap, { height }]}>
        <TradingViewChart
          key={`${tvSymbol}-${reloadNonce}`}
          symbol={tvSymbol}
          interval={interval}
          theme={isDark ? 'Dark' : 'Light'}
          locale={i18n.language.startsWith('zh') ? 'zh' : 'en'}
          timezone="Asia/Shanghai"
          preset="mobile"
          libraryPath={TV_LIBRARY_PATH}
          datafeed={session.datafeed}
          disabledFeatures={TV_DISABLED_FEATURES}
          overrides={overrides}
          loadingScreen={loadingScreen}
          onReady={handleReady}
          style={{ width: '100%', height: '100%' }}
        />

        {!chartReady && !chartError ? (
          <View
            testID="token-kline-loading"
            pointerEvents="none"
            style={[styles.overlay, { backgroundColor: colors.surfaceLowest }]}
          >
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={[styles.overlayText, { color: colors.mutedForeground }]}>
              {t('tokenDetail.chartLoading')}
            </Text>
          </View>
        ) : null}

        {chartError ? (
          <View
            testID="token-kline-error"
            style={[styles.overlay, { backgroundColor: colors.surfaceLowest }]}
          >
            <MaterialSymbol name="warning" size={20} color={colors.destructive} />
            <Text style={[styles.errorText, { color: colors.foreground }]}>
              {getErrorMessage(chartError, t('tokenDetail.chartError'))}
            </Text>
            <Pressable
              testID="token-kline-retry"
              accessibilityRole="button"
              onPress={() => {
                setChartError(null);
                setChartReady(false);
                setEmptyData(false);
                setReloadNonce((n) => n + 1);
              }}
              style={[
                styles.retryBtn,
                {
                  backgroundColor: colors.primarySoft,
                  borderColor: colors.hairlinePrimary,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <MaterialSymbol name="sync" size={14} color={colors.primary} />
              <Text style={[styles.retryText, { color: colors.primary }]}>
                {t('tokenDetail.retry')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {chartReady && !chartError && emptyData ? (
          <View
            testID="token-kline-empty"
            pointerEvents="none"
            style={[styles.emptyBadge, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
          >
            <Text style={[styles.emptyBadgeText, { color: colors.mutedForeground }]}>
              {t('tokenDetail.chartEmpty')}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { width: '100%', maxWidth: '100%', minWidth: 0, borderWidth: 1, overflow: 'hidden' },
  canvasWrap: { width: '100%', position: 'relative', overflow: 'hidden' },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 10 },
  overlayText: { fontSize: 12, fontWeight: '500' },
  errorText: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  retryBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1 },
  retryText: { fontSize: 12, fontWeight: '700' },
  emptyBadge: { position: 'absolute', top: 12, alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 5 },
  emptyBadgeText: { fontSize: 11, fontWeight: '600' },
});
