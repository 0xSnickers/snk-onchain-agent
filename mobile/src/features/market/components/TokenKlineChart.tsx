import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { KlineMark, KlineSource, MarketChain, MarketTokenOverview } from '@snk/contracts';
import type { DatafeedBar } from '@snk-tradingview-lib/datafeed';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useAppTheme } from '@/theme/useAppTheme';
import type { TvInterval } from '../utils/createMarketDatafeed';
import type { KlineMarksSummary } from '../utils/klineMarks';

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

export function TokenKlineChart({ height = 380 }: TokenKlineChartProps) {
  const { t } = useTranslation();
  const { colors, radius } = useAppTheme();

  return (
    <View
      testID="token-kline-chart"
      style={[
        styles.placeholder,
        {
          height,
          backgroundColor: colors.surfaceLowest,
          borderColor: colors.hairline,
          borderRadius: radius.lg,
        },
      ]}
    >
      <MaterialSymbol name="trending_up" size={24} color={colors.primary} />
      <Text style={[styles.text, { color: colors.mutedForeground }]}>
        {t('tokenDetail.nativeChartHint')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    width: '100%',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 8,
  },
  text: { fontSize: 12, textAlign: 'center', lineHeight: 18 },
});
