import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { MarketChain, MarketQuote } from '@snk/contracts';
import { ChainIcon, type ChainIconKey } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { adaptiveDecimal } from '@/utils/format';
import { isOfficialUsdtAddress } from '../utils/officialTokens';
import { QuickBuyReceiveCard } from './QuickBuyReceiveCard';

const QUICK_AMOUNTS = ['0.001', '0.01', '0.1', '0.5'] as const;

interface QuickBuySwapBoxProps {
  workingChain: MarketChain;
  targetChain?: MarketChain;
  tokenAddress?: string | null;
  symbol: string;
  imageUrl?: string | null;
  nativeTargetChain?: ChainIconKey | null;
  payAsset: 'BNB' | 'SOL' | 'USDT';
  onChangePayAsset: (asset: 'BNB' | 'SOL' | 'USDT') => void;
  amount: string;
  onChangeAmount: (val: string) => void;
  ledgerBalance: string | undefined;
  ledgerBalanceSymbol: 'BNB' | 'USDT' | null;
  canMax: boolean;
  insufficientBalance: boolean;
  quote: MarketQuote | null;
  quoteLoading: boolean;
  quoteError: string | null;
  quoteDisabledReason: string | null;
  onRetryQuote: () => void;
}

export function QuickBuySwapBox({
  workingChain,
  targetChain,
  tokenAddress,
  symbol,
  imageUrl,
  nativeTargetChain = null,
  payAsset,
  onChangePayAsset,
  amount,
  onChangeAmount,
  ledgerBalance,
  ledgerBalanceSymbol,
  canMax,
  insufficientBalance,
  quote,
  quoteLoading,
  quoteError,
  quoteDisabledReason,
  onRetryQuote,
}: QuickBuySwapBoxProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const resolvedTargetChain = targetChain ?? workingChain;
  const isUsdtTarget = isOfficialUsdtAddress(tokenAddress, resolvedTargetChain);
  const payAssets: readonly ('BNB' | 'SOL' | 'USDT')[] =
    workingChain === 'solana' ? ['SOL'] : isUsdtTarget ? ['BNB'] : ['USDT', 'BNB'];

  return (
    <View style={styles.swapStack}>
      <View
        testID="quickbuy-pay-card"
        style={[
          styles.tileBox,
          {
            backgroundColor: colors.surfaceContainer,
            borderColor: insufficientBalance ? colors.destructive : colors.hairline,
            borderRadius: radius.xl,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={[styles.boxLabel, { color: colors.outline }]}>{t('quickBuy.payLabel')}</Text>
          {ledgerBalance != null && ledgerBalanceSymbol && payAsset === ledgerBalanceSymbol ? (
            <Pressable
              accessibilityRole="button"
              testID="quickbuy-max-btn"
              disabled={!canMax}
              onPress={() => {
                if (canMax) onChangeAmount(ledgerBalance);
              }}
              style={[styles.inlineRow, { opacity: canMax ? 1 : 0.65 }]}
            >
              <Text
                testID="quickbuy-balance-text"
                style={[styles.volText, { color: colors.mutedForeground, fontFamily: fonts.mono }]}
              >
                {t('quickBuy.balanceLabel')} {adaptiveDecimal(ledgerBalance)} {ledgerBalanceSymbol}
              </Text>
              <View
                style={[
                  styles.maxPill,
                  {
                    backgroundColor: canMax ? colors.primarySoft : colors.surfaceHigh,
                    borderRadius: radius.sm,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.maxTag,
                    { color: canMax ? colors.primary : colors.outline, fontFamily: fonts.mono },
                  ]}
                >
                  {t('quickBuy.max')}
                </Text>
              </View>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.inputRow}>
          <View
            style={[
              styles.assetSwitchBox,
              { backgroundColor: colors.surfaceHigh, borderColor: colors.hairline, borderRadius: radius.lg },
            ]}
          >
            {payAssets.map((asset) => {
              const active = payAsset === asset;
              return (
                <Pressable
                  key={asset}
                  accessibilityRole="button"
                  onPress={() => onChangePayAsset(asset)}
                  style={[
                    styles.assetPill,
                    { borderRadius: radius.md, backgroundColor: active ? colors.primary : 'transparent' },
                  ]}
                >
                  {asset === 'BNB' || asset === 'SOL' ? (
                    <ChainIcon
                      chain={asset === 'SOL' ? 'solana' : 'bsc'}
                      size={14}
                      rounded
                      testID={`quickbuy-pay-icon-${asset.toLowerCase()}`}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.assetPillText,
                      { color: active ? colors.primaryForeground : colors.mutedForeground, fontFamily: fonts.mono },
                    ]}
                  >
                    {asset}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <TextInput
            accessibilityLabel={t('quickBuy.payLabel')}
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={onChangeAmount}
            placeholder="0.00"
            placeholderTextColor={colors.outline}
            style={[styles.amountInput, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.heading }]}
          />
        </View>

        {insufficientBalance ? (
          <View
            testID="quickbuy-insufficient-balance"
            style={[
              styles.balanceWarnRow,
              {
                backgroundColor: colors.destructiveSoft,
                borderColor: 'rgba(248, 113, 113, 0.35)',
                borderRadius: radius.md,
              },
            ]}
          >
            <MaterialSymbol name="error_outline" size={13} color={colors.destructive} />
            <Text style={[styles.balanceWarnText, { color: colors.destructive }]}>
              {t('quickBuy.insufficientBalanceShort', {
                balance: adaptiveDecimal(ledgerBalance),
                asset: payAsset,
              })}
            </Text>
          </View>
        ) : null}

        <View style={styles.quickPillRow}>
          {QUICK_AMOUNTS.map((preset) => {
            const selected = amount === preset;
            return (
              <Pressable
                key={preset}
                accessibilityRole="button"
                onPress={() => onChangeAmount(preset)}
                style={[
                  styles.quickPill,
                  {
                    borderRadius: radius.md,
                    backgroundColor: selected ? colors.primary : colors.surfaceHigh,
                    borderColor: selected ? colors.primary : colors.hairline,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.quickPillText,
                    { color: selected ? colors.primaryForeground : colors.mutedForeground, fontFamily: fonts.mono },
                  ]}
                >
                  {preset}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.arrowOverlayWrap} pointerEvents="none">
        <View
          testID="quickbuy-direction-badge"
          style={[
            styles.arrowCircle,
            { backgroundColor: colors.surfaceHighest, borderColor: colors.surfaceLow },
            webGlow('0 4px 12px rgba(0, 0, 0, 0.45)'),
          ]}
        >
          <MaterialSymbol name="arrow_downward" size={14} color={colors.primary} />
        </View>
      </View>

      <QuickBuyReceiveCard
        symbol={symbol}
        tokenAddress={tokenAddress}
        targetChain={resolvedTargetChain}
        imageUrl={imageUrl}
        nativeTargetChain={nativeTargetChain}
        quote={quote}
        quoteLoading={quoteLoading}
        quoteError={quoteError}
        quoteDisabledReason={quoteDisabledReason}
        onRetryQuote={onRetryQuote}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  swapStack: { gap: 5, position: 'relative' },
  tileBox: { gap: 6, borderWidth: 1, padding: 9 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  boxLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.3 },
  volText: { fontSize: 10 },
  maxPill: { paddingHorizontal: 5, paddingVertical: 1.5 },
  maxTag: { fontSize: 9.5, fontWeight: '700' },
  inputRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  assetSwitchBox: { flexDirection: 'row', padding: 2.5, gap: 2.5, borderWidth: 1 },
  assetPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
  assetPillText: { fontSize: 12, fontWeight: '700' },
  amountInput: { flex: 1, minWidth: 0, width: 0, textAlign: 'right', fontSize: 22, fontWeight: '700', paddingVertical: 0 },
  balanceWarnRow: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 4 },
  balanceWarnText: { fontSize: 10.5, fontWeight: '600', flex: 1 },
  quickPillRow: { flexDirection: 'row', gap: 5 },
  quickPill: { flex: 1, paddingVertical: 4, alignItems: 'center', borderWidth: 1 },
  quickPillText: { fontSize: 10.5, fontWeight: '700' },
  arrowOverlayWrap: { alignItems: 'center', marginVertical: -15, zIndex: 5 },
  arrowCircle: { width: 26, height: 26, borderRadius: 999, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
