import { StyleSheet, Text, View } from 'react-native';
import type { DatafeedBar } from '@snk-tradingview-lib/datafeed';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';

const SUBSCRIPT_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];

function toSubscript(n: number): string {
  return String(n)
    .split('')
    .map((d) => SUBSCRIPT_DIGITS[Number(d)] ?? d)
    .join('');
}

export function formatCompactKlinePrice(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value >= 1000) return value.toFixed(1);
  if (value >= 1) return value.toFixed(3).replace(/\.?0+$/, '');
  if (value >= 0.001) return value.toFixed(5).replace(/\.?0+$/, '');
  const fixed = value.toFixed(12);
  const match = fixed.match(/^0\.(0+)(\d+)/);
  if (!match) return value.toPrecision(4);
  const zeroCount = match[1]?.length ?? 0;
  const sig = (match[2] ?? '').slice(0, 4).replace(/0+$/, '') || '0';
  return `0.0${toSubscript(zeroCount)}${sig}`;
}

export const TV_DISABLED_FEATURES = ['legend_widget'];

export function buildTvChartOverrides(isDark: boolean): Record<string, string | number | boolean> {
  return {
    'paneProperties.backgroundType': 'solid',
    'paneProperties.background': isDark ? '#13121c' : '#ffffff',
    'paneProperties.topMargin': 30,
    'paneProperties.bottomMargin': 10,
    'paneProperties.vertGridProperties.color': isDark
      ? 'rgba(77, 67, 84, 0.24)'
      : 'rgba(118, 107, 133, 0.16)',
    'paneProperties.horzGridProperties.color': isDark
      ? 'rgba(77, 67, 84, 0.24)'
      : 'rgba(118, 107, 133, 0.16)',
    'scalesProperties.textColor': isDark ? '#988d9f' : '#5f566e',
    'scalesProperties.lineColor': isDark
      ? 'rgba(77, 67, 84, 0.34)'
      : 'rgba(118, 107, 133, 0.24)',
    'mainSeriesProperties.candleStyle.upColor': '#34d399',
    'mainSeriesProperties.candleStyle.downColor': '#f87171',
    'mainSeriesProperties.candleStyle.borderUpColor': '#34d399',
    'mainSeriesProperties.candleStyle.borderDownColor': '#f87171',
    'mainSeriesProperties.candleStyle.wickUpColor': '#34d399',
    'mainSeriesProperties.candleStyle.wickDownColor': '#f87171',
  };
}

export function TokenKlineOhlcBar({ bar }: { bar: DatafeedBar | null }) {
  const { colors, fonts } = useAppTheme();

  if (!bar) return null;

  const changePct = bar.open > 0 ? ((bar.close - bar.open) / bar.open) * 100 : null;
  const positive = (changePct ?? 0) >= 0;
  const toneColor = positive ? colors.emerald : colors.destructive;
  const pctText =
    changePct == null
      ? '—'
      : `${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%`;

  return (
    <View
      testID="token-kline-ohlc-bar"
      style={[
        styles.bar,
        {
          backgroundColor: colors.surfaceLow,
          borderBottomColor: colors.hairline,
        },
      ]}
    >
      <View style={styles.ohlcGroup}>
        <Text numberOfLines={1} style={[styles.item, tabularNumStyle, { color: colors.outline, fontFamily: fonts.mono }]}>
          O <Text style={{ color: colors.foreground }}>{formatCompactKlinePrice(bar.open)}</Text>
        </Text>
        <Text numberOfLines={1} style={[styles.item, tabularNumStyle, { color: colors.outline, fontFamily: fonts.mono }]}>
          H <Text style={{ color: colors.emerald }}>{formatCompactKlinePrice(bar.high)}</Text>
        </Text>
        <Text numberOfLines={1} style={[styles.item, tabularNumStyle, { color: colors.outline, fontFamily: fonts.mono }]}>
          L <Text style={{ color: colors.destructive }}>{formatCompactKlinePrice(bar.low)}</Text>
        </Text>
        <Text numberOfLines={1} style={[styles.item, tabularNumStyle, { color: colors.outline, fontFamily: fonts.mono }]}>
          C <Text style={{ color: toneColor }}>{formatCompactKlinePrice(bar.close)}</Text>
        </Text>
      </View>

      <View
        testID="token-kline-change-badge"
        style={[
          styles.pctBadge,
          { backgroundColor: positive ? colors.emeraldContainer : colors.destructiveSoft },
        ]}
      >
        <Text style={[styles.pctText, tabularNumStyle, { color: toneColor, fontFamily: fonts.mono }]}>
          {pctText}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderBottomWidth: 1,
    width: '100%',
    minWidth: 0,
  },
  ohlcGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
    flexWrap: 'wrap',
  },
  item: { fontSize: 10, fontWeight: '600' },
  pctBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    flexShrink: 0,
  },
  pctText: { fontSize: 10.5, fontWeight: '700' },
});
