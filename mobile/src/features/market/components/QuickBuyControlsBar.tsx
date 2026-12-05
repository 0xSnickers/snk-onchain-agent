import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { MarketChain, MarketQuote } from '@snk/contracts';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { QUICK_BUY_SLIPPAGES, type QuickBuySlippage } from '../hooks/useQuickBuyState';
import { getChainAggregators } from '../utils/quickBuyHelpers';

interface QuickBuyControlsBarProps {
  chain: MarketChain;
  quote: MarketQuote | null;
  slippage: QuickBuySlippage;
  onChangeSlippage: (next: QuickBuySlippage) => void;
  feeDisplay: string;
}

export function QuickBuyControlsBar({
  chain,
  quote,
  slippage,
  onChangeSlippage,
  feeDisplay,
}: QuickBuyControlsBarProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const aggregators = getChainAggregators(chain, quote);

  return (
    <View
      testID="quickbuy-controls-bar"
      style={[
        styles.box,
        {
          backgroundColor: colors.surfaceContainer,
          borderColor: colors.hairline,
          borderRadius: radius.lg,
        },
      ]}
    >
      <View testID="quickbuy-aggregator-bar" style={styles.row}>
        <Text style={[styles.label, { color: colors.outline, fontFamily: fonts.mono }]}>
          {t('quickBuy.aggregatorLabel')}
        </Text>
        <View style={styles.chipGroup}>
          {aggregators.map((item) => (
            <View
              key={item.id}
              testID={`quickbuy-agg-${item.id}`}
              accessibilityState={{ selected: item.active }}
              style={[
                styles.aggChip,
                {
                  borderRadius: radius.sm,
                  backgroundColor: item.active ? colors.primarySoft : colors.surfaceHigh,
                  borderColor: item.active ? colors.hairlinePrimary : colors.hairline,
                },
              ]}
            >
              {item.quoted ? (
                <View style={[styles.dot, { backgroundColor: colors.emerald }]} />
              ) : null}
              <Text
                numberOfLines={1}
                testID={`quickbuy-agg-${item.id}-label`}
                style={[
                  styles.chipText,
                  {
                    color: item.active ? colors.primary : colors.mutedForeground,
                    fontFamily: fonts.mono,
                  },
                ]}
              >
                {item.label}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

      <View testID="quickbuy-metrics-row" style={styles.row}>
        <View style={styles.slippageWrap}>
          <Text style={[styles.label, { color: colors.outline, fontFamily: fonts.mono }]}>
            {t('quickBuy.slippage')}
          </Text>
          <View style={styles.pillGroup}>
            {QUICK_BUY_SLIPPAGES.map((item) => {
              const selected = slippage === item;
              return (
                <Pressable
                  key={item}
                  testID={`quickbuy-slippage-${item.replace('%', '')}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => onChangeSlippage(item)}
                  style={[
                    styles.slipPill,
                    {
                      borderRadius: radius.sm,
                      backgroundColor: selected ? colors.primary : colors.surfaceHigh,
                      borderColor: selected ? colors.primary : colors.hairline,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.slipText,
                      tabularNumStyle,
                      {
                        color: selected ? colors.primaryForeground : colors.mutedForeground,
                        fontFamily: fonts.mono,
                      },
                    ]}
                  >
                    {item}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.feeWrap}>
          <Text style={[styles.label, { color: colors.outline, fontFamily: fonts.mono }]}>
            {t('quickBuy.feeLabel')}
          </Text>
          <Text
            numberOfLines={1}
            testID="quickbuy-fee-value"
            style={[
              styles.feeVal,
              tabularNumStyle,
              { color: colors.mutedForeground, fontFamily: fonts.mono },
            ]}
          >
            {feeDisplay}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, paddingHorizontal: 9, paddingVertical: 6, gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  divider: { height: StyleSheet.hairlineWidth },
  label: { fontSize: 10, fontWeight: '500', flexShrink: 0 },
  chipGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  aggChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  dot: { width: 5, height: 5, borderRadius: 999 },
  chipText: { fontSize: 10, fontWeight: '700' },
  slippageWrap: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  pillGroup: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  slipPill: { borderWidth: 1, paddingHorizontal: 5.5, paddingVertical: 2 },
  slipText: { fontSize: 9.5, fontWeight: '700' },
  feeWrap: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  feeVal: { fontSize: 10, fontWeight: '600', flexShrink: 1 },
});
