import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import type { NativePricesErrorKind } from '../utils/nativePrices';

interface WalletNativePricePillsProps {
  bnbPriceUsd: string;
  solPriceUsd: string;
  errorKind?: NativePricesErrorKind | null;
  isRetrying?: boolean;
  onRetry?: () => void;
}

export function WalletNativePricePills({
  bnbPriceUsd,
  solPriceUsd,
  errorKind = null,
  isRetrying = false,
  onRetry,
}: WalletNativePricePillsProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();

  const errorMessage =
    errorKind === 'rpc_unset'
      ? t('wallet.nativePricesRpcUnset')
      : errorKind === 'unavailable'
        ? t('wallet.nativePricesUnavailable')
        : null;

  return (
    <View
      testID="wallet-native-prices"
      style={[
        styles.section,
        { borderTopColor: colors.hairline, paddingTop: spacing.sm, gap: spacing.xs },
      ]}
    >
      <View style={[styles.row, { gap: spacing.sm }]}>
        <View
          testID="wallet-native-price-bnb"
          style={[
            styles.pill,
            {
              backgroundColor: colors.surfaceHigh,
              borderColor: colors.hairlinePrimary,
              borderRadius: radius.md,
              paddingHorizontal: spacing.sm + 2,
              paddingVertical: spacing.xs + 2,
            },
          ]}
        >
          <ChainIcon chain="bsc" size={14} rounded testID="wallet-native-price-bnb-icon" />
          <Text
            numberOfLines={1}
            style={[
              styles.priceText,
              tabularNumStyle,
              { color: colors.foreground, fontFamily: fonts.mono },
            ]}
          >
            <Text style={[styles.symbolText, { color: colors.outline }]}>BNB</Text>
            {` ${bnbPriceUsd}`}
          </Text>
        </View>
        <View
          testID="wallet-native-price-sol"
          style={[
            styles.pill,
            {
              backgroundColor: colors.surfaceHigh,
              borderColor: colors.hairlinePrimary,
              borderRadius: radius.md,
              paddingHorizontal: spacing.sm + 2,
              paddingVertical: spacing.xs + 2,
            },
          ]}
        >
          <ChainIcon chain="solana" size={14} rounded testID="wallet-native-price-sol-icon" />
          <Text
            numberOfLines={1}
            style={[
              styles.priceText,
              tabularNumStyle,
              { color: colors.foreground, fontFamily: fonts.mono },
            ]}
          >
            <Text style={[styles.symbolText, { color: colors.outline }]}>SOL</Text>
            {` ${solPriceUsd}`}
          </Text>
        </View>
      </View>

      {errorMessage ? (
        <View
          testID="wallet-native-prices-error"
          accessibilityRole="alert"
          style={[styles.errorRow, { gap: spacing.sm }]}
        >
          <View style={[styles.errorMeta, { gap: spacing.xs }]}>
            <MaterialSymbol name="warning" size={13} color={colors.tertiary} />
            <Text numberOfLines={2} style={[styles.errorText, { color: colors.mutedForeground }]}>
              {errorMessage}
            </Text>
          </View>
          {onRetry ? (
            <Pressable
              testID="wallet-native-prices-retry"
              accessibilityRole="button"
              accessibilityLabel={t('wallet.nativePricesRetry')}
              disabled={isRetrying}
              onPress={onRetry}
              style={[
                styles.retryBtn,
                {
                  backgroundColor: colors.primarySoft,
                  borderRadius: radius.pill,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: spacing.xs,
                  opacity: isRetrying ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.retryText, { color: colors.primary }]}>
                {t('common.retry')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { borderTopWidth: 1, zIndex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    minWidth: 0,
  },
  priceText: { fontSize: 12, fontWeight: '700', flexShrink: 1 },
  symbolText: { fontSize: 11, fontWeight: '600' },
  errorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  errorMeta: { flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0 },
  errorText: { fontSize: 10.5, flexShrink: 1 },
  retryBtn: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
  retryText: { fontSize: 10.5, fontWeight: '600' },
});
