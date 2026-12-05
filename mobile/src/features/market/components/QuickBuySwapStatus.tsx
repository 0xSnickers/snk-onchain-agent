import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { MarketSwapResult } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useAppTheme } from '@/theme/useAppTheme';
import type { SwapErrorPresentation } from '../utils/quickBuyHelpers';

interface QuickBuySwapStatusProps {
  result: MarketSwapResult | null;
  error: SwapErrorPresentation | null;
}

export function QuickBuySwapStatus({ result, error }: QuickBuySwapStatusProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  if (result) {
    const statusText =
      result.status === 'SUCCEEDED'
        ? t('quickBuy.swapResultSucceeded')
        : t('quickBuy.swapResultSubmitted');

    return (
      <View
        testID="quickbuy-swap-result"
        style={[
          styles.panel,
          {
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            borderColor: 'rgba(16, 185, 129, 0.35)',
            borderRadius: radius.md,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <MaterialSymbol name="check_circle" size={14} color={colors.emerald} />
          <Text style={[styles.title, { color: colors.emerald }]}>{statusText}</Text>
          <Text style={[styles.codeTag, { color: colors.emerald, fontFamily: fonts.mono }]}>
            {result.status}
          </Text>
        </View>
        {result.txHash ? (
          <Text testID="quickbuy-swap-txhash" style={[styles.monoLine, { color: colors.foreground, fontFamily: fonts.mono }]}>
            txHash: {result.txHash}
          </Text>
        ) : null}
        {result.orderId ? (
          <Text testID="quickbuy-swap-orderid" style={[styles.monoLine, { color: colors.foreground, fontFamily: fonts.mono }]}>
            orderId: {result.orderId}
          </Text>
        ) : null}
      </View>
    );
  }

  if (error) {
    return (
      <View
        testID="quickbuy-swap-error"
        style={[
          styles.panel,
          {
            backgroundColor: colors.destructiveSoft,
            borderColor: 'rgba(248, 113, 113, 0.35)',
            borderRadius: radius.md,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <MaterialSymbol name="error_outline" size={14} color={colors.destructive} />
          <Text
            testID="quickbuy-swap-error-code"
            style={[styles.codeTag, { color: colors.destructive, fontFamily: fonts.mono }]}
          >
            {error.code}
          </Text>
        </View>
        <Text style={[styles.body, { color: colors.foreground }]}>{error.headline}</Text>
        {error.detail ? (
          <Text style={[styles.detail, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
            {error.detail}
          </Text>
        ) : null}
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7, gap: 3 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  title: { fontSize: 11.5, fontWeight: '700' },
  codeTag: { fontSize: 10.5, fontWeight: '700' },
  body: { fontSize: 11, lineHeight: 15 },
  detail: { fontSize: 10, lineHeight: 13.5 },
  monoLine: { fontSize: 10.5, lineHeight: 14 },
});
