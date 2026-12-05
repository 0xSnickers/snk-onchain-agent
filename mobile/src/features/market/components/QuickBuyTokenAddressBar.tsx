import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { MarketChain, MarketToken } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useAppTheme } from '@/theme/useAppTheme';
import { shortAddress } from '@/utils/format';

interface QuickBuyTokenAddressBarProps {
  chain: MarketChain;
  value: string;
  onChangeValue: (val: string) => void;
  onSubmitLookup: () => void;
  onClear: () => void;
  isLoading: boolean;
  resolvedToken: MarketToken | null;
  errorMessage: string | null;
}

export function QuickBuyTokenAddressBar({
  chain,
  value,
  onChangeValue,
  onSubmitLookup,
  onClear,
  isLoading,
  resolvedToken,
  errorMessage,
}: QuickBuyTokenAddressBarProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  const placeholder =
    chain === 'solana'
      ? t('quickBuy.tokenAddressPlaceholderSolana')
      : t('quickBuy.tokenAddressPlaceholderBsc');
  const trimmed = value.trim();

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.inputBar,
          {
            backgroundColor: colors.surfaceContainer,
            borderColor: errorMessage
              ? colors.destructive
              : resolvedToken
                ? colors.hairlinePrimary
                : colors.hairline,
            borderRadius: radius.md,
          },
        ]}
      >
        <MaterialSymbol name="search" size={14} color={colors.outline} />
        <TextInput
          testID="quickbuy-token-address-input"
          accessibilityLabel={t('quickBuy.tokenAddressLabel')}
          value={value}
          onChangeText={onChangeValue}
          onSubmitEditing={onSubmitLookup}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          placeholder={placeholder}
          placeholderTextColor={colors.outline}
          style={[styles.input, { color: colors.foreground, fontFamily: fonts.mono }]}
        />
        {trimmed.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('quickBuy.lookupClear')}
            testID="quickbuy-token-clear-btn"
            onPress={onClear}
            hitSlop={6}
            style={styles.clearIconBtn}
          >
            <MaterialSymbol name="close" size={13} color={colors.mutedForeground} />
          </Pressable>
        ) : null}
        <Pressable
          testID="quickbuy-token-lookup-btn"
          accessibilityRole="button"
          disabled={trimmed.length === 0 || isLoading}
          onPress={onSubmitLookup}
          style={[
            styles.lookupBtn,
            {
              backgroundColor: trimmed.length > 0 ? colors.primarySoft : colors.surfaceHigh,
              borderRadius: radius.sm,
              opacity: trimmed.length === 0 || isLoading ? 0.55 : 1,
            },
          ]}
        >
          <Text style={[styles.lookupBtnText, { color: colors.primary, fontFamily: fonts.mono }]}>
            {t('quickBuy.lookupAction')}
          </Text>
        </Pressable>
      </View>

      {isLoading ? (
        <Text
          testID="quickbuy-token-loading"
          style={[styles.statusText, { color: colors.secondary, fontFamily: fonts.mono }]}
        >
          {t('quickBuy.lookupLoading')}
        </Text>
      ) : errorMessage ? (
        <View
          testID="quickbuy-token-error"
          style={[
            styles.errorBox,
            {
              backgroundColor: colors.destructiveSoft,
              borderColor: 'rgba(248, 113, 113, 0.35)',
              borderRadius: radius.md,
            },
          ]}
        >
          <MaterialSymbol name="error_outline" size={12} color={colors.destructive} />
          <Text style={[styles.errorText, { color: colors.destructive }]}>{errorMessage}</Text>
        </View>
      ) : resolvedToken ? (
        <View testID="quickbuy-token-resolved" style={styles.resolvedRow}>
          <MaterialSymbol name="verified" size={11} color={colors.emerald} />
          <Text
            numberOfLines={1}
            style={[styles.statusText, { color: colors.emerald, fontFamily: fonts.mono }]}
          >
            {t('quickBuy.lookupResolved', { decimals: resolvedToken.decimals })} ·{' '}
            {shortAddress(resolvedToken.address)}
            {resolvedToken.symbol ? '' : ` · ${t('quickBuy.lookupNoSymbol')}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  input: { flex: 1, minWidth: 0, width: 0, fontSize: 11, paddingVertical: 3 },
  clearIconBtn: { padding: 2 },
  lookupBtn: { paddingHorizontal: 8, paddingVertical: 3.5 },
  lookupBtnText: { fontSize: 10.5, fontWeight: '700' },
  statusText: { fontSize: 10, flexShrink: 1 },
  resolvedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  errorText: { fontSize: 10.5, lineHeight: 14, flex: 1 },
});
