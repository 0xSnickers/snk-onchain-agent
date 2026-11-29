import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { MarketChain, MarketQuote } from '@snk/contracts';
import type { ChainIconKey } from '@/components/ui/ChainIcon';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { adaptiveDecimal } from '@/utils/format';
import { sanitizeSwapImageUrl } from '../utils/quickBuyHelpers';

interface QuickBuyReceiveCardProps {
  symbol: string;
  tokenAddress?: string | null;
  targetChain?: MarketChain;
  imageUrl?: string | null;
  nativeTargetChain?: ChainIconKey | null;
  quote: MarketQuote | null;
  quoteLoading: boolean;
  quoteError: string | null;
  quoteDisabledReason: string | null;
  onRetryQuote: () => void;
}

export function QuickBuyReceiveCard({
  symbol,
  tokenAddress,
  targetChain,
  imageUrl,
  nativeTargetChain = null,
  quote,
  quoteLoading,
  quoteError,
  quoteDisabledReason,
  onRetryQuote,
}: QuickBuyReceiveCardProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const safeImageUrl = sanitizeSwapImageUrl(imageUrl);
  const receiveHeaderRight = quote
    ? quote.minOutAmount
      ? t('quickBuy.quoteMinOut', { amount: adaptiveDecimal(quote.minOutAmount) })
      : t('quickBuy.quoteMinOutUnknown')
    : '—';

  return (
    <View
      testID="quickbuy-receive-card"
      style={[
        styles.tileBox,
        {
          backgroundColor: colors.surfaceContainer,
          borderColor: quoteError ? colors.destructive : colors.hairlinePrimary,
          borderRadius: radius.lg,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <Text style={[styles.boxLabel, { color: colors.outline }]}>{t('quickBuy.receiveLabel')}</Text>
        <Text
          numberOfLines={1}
          testID="quickbuy-quote-minout"
          style={[styles.volText, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono, flexShrink: 1 }]}
        >
          {receiveHeaderRight}
        </Text>
      </View>

      <View style={styles.inputRow}>
        <View
          style={[
            styles.receiveTokenPill,
            { backgroundColor: colors.surfaceHigh, borderColor: colors.hairline, borderRadius: radius.md },
          ]}
        >
          <TokenAvatar
            imageUrl={safeImageUrl}
            symbol={symbol}
            tokenAddress={tokenAddress}
            chain={targetChain}
            nativeChain={nativeTargetChain}
            size={20}
            initialsLength={1}
            fontSize={9.5}
            fontFamily="mono"
            testID="quickbuy-receive-avatar"
          />
          <Text
            numberOfLines={1}
            testID="quickbuy-receive-symbol"
            style={[styles.receiveSymbolText, { color: colors.foreground, fontFamily: fonts.mono }]}
          >
            {symbol}
          </Text>
        </View>

        {quoteDisabledReason ? (
          <Text testID="quickbuy-quote-disabled" style={[styles.quoteStatusText, { color: colors.mutedForeground }]}>
            {quoteDisabledReason}
          </Text>
        ) : quoteLoading ? (
          <Text testID="quickbuy-quote-loading" style={[styles.quoteStatusText, { color: colors.secondary, fontFamily: fonts.mono }]}>
            {t('quickBuy.quoteLoading')}
          </Text>
        ) : quote ? (
          <Text
            numberOfLines={1}
            testID="quickbuy-quote-out"
            style={[styles.receiveVal, tabularNumStyle, { color: colors.primary, fontFamily: fonts.heading }]}
          >
            {adaptiveDecimal(quote.outAmount)}
          </Text>
        ) : quoteError ? (
          <View style={styles.quoteErrWrap}>
            <Text testID="quickbuy-quote-error" style={[styles.quoteStatusText, { color: colors.tertiary }]}>
              {quoteError}
            </Text>
            <Pressable
              accessibilityRole="button"
              testID="quickbuy-quote-retry"
              onPress={onRetryQuote}
              style={[styles.retryPill, { backgroundColor: colors.surfaceHigh, borderRadius: radius.sm }]}
            >
              <Text style={[styles.retryText, { color: colors.primary, fontFamily: fonts.mono }]}>
                {t('quickBuy.quoteRetry')}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Text style={[styles.receiveVal, { color: colors.outline, fontFamily: fonts.heading }]}>—</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tileBox: { gap: 6, borderWidth: 1, padding: 9 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  boxLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.3 },
  volText: { fontSize: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  receiveTokenPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 5, borderWidth: 1, maxWidth: '46%' },
  receiveSymbolText: { fontSize: 12, fontWeight: '700', flexShrink: 1 },
  receiveVal: { flex: 1, textAlign: 'right', fontSize: 20, fontWeight: '700' },
  quoteStatusText: { fontSize: 10.5, flexShrink: 1, textAlign: 'right', lineHeight: 14 },
  quoteErrWrap: { flex: 1, alignItems: 'flex-end', gap: 3 },
  retryPill: { paddingHorizontal: 7, paddingVertical: 2.5 },
  retryText: { fontSize: 10, fontWeight: '700' },
});
