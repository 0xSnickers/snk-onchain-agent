import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { MarketChain } from '@snk/contracts';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useQuickBuyLauncher } from '@/features/market/hooks/useQuickBuyLauncher';
import { tabularNumStyle, webBlurOrb, webGlow, webGradient } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { shortAddress } from '@/utils/format';
import { copyText } from '@/utils/platform';
import { useWalletUiStore } from '../store/walletUiStore';
import type { EffectiveConnectState } from '../utils/bawConnect';

interface WalletHeroCardProps {
  totalUsd: string;
  bnbPriceUsd: string;
  solPriceUsd: string;
  address: string | undefined;
  isConnected: boolean;
  effectiveState: EffectiveConnectState;
  hasHoldings: boolean;
  activeChain: MarketChain;
  balanceHidden: boolean;
  onToggleHidden: () => void;
}

const QUICK_ACTIONS = [
  { key: 'send', icon: 'arrow_outward', primary: false, href: '/send' },
  { key: 'receive', icon: 'south_west', primary: false, href: '/receive' },
  { key: 'swap', icon: 'swap_horiz', primary: false, href: null },
  { key: 'strategy', icon: 'auto_fix_high', primary: true, href: '/radar' },
] as const;

export function WalletHeroCard({
  totalUsd,
  bnbPriceUsd,
  solPriceUsd,
  address,
  isConnected,
  effectiveState,
  hasHoldings,
  activeChain,
  balanceHidden,
  onToggleHidden,
}: WalletHeroCardProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const showToast = useWalletUiStore((state) => state.showToast);
  const { openSwapPreview, isOpening } = useQuickBuyLauncher();
  const chainLabel = activeChain === 'solana' ? 'Solana' : 'BSC';

  const statusChipLabel = isConnected
    ? t('wallet.noChainAddressChip', { chain: chainLabel })
    : effectiveState === 'WAITING' || effectiveState === 'CREATING' || effectiveState === 'VERIFIED'
      ? t('wallet.authorizingPill')
      : effectiveState === 'EXPIRED'
        ? t('connect.expiredTitle')
        : effectiveState === 'FAILED'
          ? t('connect.failedTitle')
          : t('wallet.unconnectedChip');

  const subnote = !isConnected
    ? t('wallet.unconnectedHint')
    : !address
      ? t('wallet.noChainAddressHint', { chain: chainLabel })
      : hasHoldings
        ? null
        : t('wallet.holdingsPendingHint');

  return (
    <View
      style={[
        styles.heroCard,
        {
          backgroundColor: colors.surfaceContainer,
          borderColor: colors.hairlinePrimary,
          borderRadius: radius.xl,
          padding: spacing.xl,
        },
        webGradient('linear-gradient(135deg, #292933 0%, #1f1f28 52%, #0d0d16 100%)'),
        webGlow('0 8px 32px rgba(183, 109, 255, 0.18)'),
      ]}
    >
      <View style={[styles.orbTopRight, webBlurOrb(42)]} pointerEvents="none" />
      <View style={[styles.orbBottomLeft, webBlurOrb(36)]} pointerEvents="none" />

      <View style={styles.heroTopRow}>
        <View style={styles.heroLabelGroup}>
          <Text style={[styles.heroLabel, { color: colors.outline }]}>{t('wallet.totalValuation')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="toggle-balance-visibility"
            onPress={onToggleHidden}
            hitSlop={8}
          >
            <MaterialSymbol
              name={balanceHidden ? 'visibility_off' : 'visibility'}
              size={17}
              color={colors.mutedForeground}
            />
          </Pressable>
        </View>

        {isConnected && address ? (
          <Pressable
            testID="wallet-hero-address-chip"
            accessibilityRole="button"
            onPress={async () => {
              const ok = await copyText(address);
              showToast(ok ? t('shell.copied') : t('shell.copyFailed'));
            }}
            style={[styles.statusChip, { backgroundColor: colors.emeraldContainer, borderRadius: radius.pill }]}
          >
            <MaterialSymbol name="verified_user" size={12} color={colors.emerald} filled />
            <Text style={[styles.statusChipText, { color: colors.emerald, fontFamily: fonts.mono }]}>
              {shortAddress(address)}
            </Text>
            <MaterialSymbol name="content_copy" size={11} color={colors.emerald} />
          </Pressable>
        ) : (
          <Pressable
            testID="wallet-hero-connect-chip"
            accessibilityRole="button"
            onPress={() => router.push('/connect')}
            style={[styles.statusChip, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
          >
            <MaterialSymbol name="qr_code_scanner" size={12} color={colors.primary} />
            <Text style={[styles.statusChipText, { color: colors.primary, fontFamily: fonts.mono }]}>
              {statusChipLabel}
            </Text>
          </Pressable>
        )}
      </View>

      <View style={styles.heroBalanceRow}>
        <View style={styles.heroBalanceCol}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.heroAmount, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.heading }]}
          >
            {balanceHidden ? '••••••••' : totalUsd}
          </Text>
          {subnote ? <Text style={[styles.heroSubnote, { color: colors.outline }]}>{subnote}</Text> : null}
        </View>
        <View style={styles.historyPlaceholder}>
          <View style={[styles.historyLine, { backgroundColor: colors.outlineVariant }]} />
          <Text style={[styles.historyText, { color: colors.outline }]}>{t('wallet.noHistory')}</Text>
        </View>
      </View>

      <View
        testID="wallet-native-prices"
        style={[
          styles.nativePriceSection,
          { borderTopColor: colors.hairline, paddingTop: spacing.sm },
        ]}
      >
        <View style={styles.nativePriceRow}>
          <View
            testID="wallet-native-price-bnb"
            style={[
              styles.nativePricePill,
              {
                backgroundColor: colors.surfaceHigh,
                borderColor: colors.hairlinePrimary,
                borderRadius: radius.md,
              },
            ]}
          >
            <ChainIcon chain="bsc" size={14} rounded testID="wallet-native-price-bnb-icon" />
            <Text
              numberOfLines={1}
              style={[
                styles.nativePriceText,
                tabularNumStyle,
                { color: colors.foreground, fontFamily: fonts.mono },
              ]}
            >
              <Text style={[styles.nativePriceSymbol, { color: colors.outline }]}>BNB</Text>
              {` ${bnbPriceUsd}`}
            </Text>
          </View>
          <View
            testID="wallet-native-price-sol"
            style={[
              styles.nativePricePill,
              {
                backgroundColor: colors.surfaceHigh,
                borderColor: colors.hairlinePrimary,
                borderRadius: radius.md,
              },
            ]}
          >
            <ChainIcon chain="solana" size={14} rounded testID="wallet-native-price-sol-icon" />
            <Text
              numberOfLines={1}
              style={[
                styles.nativePriceText,
                tabularNumStyle,
                { color: colors.foreground, fontFamily: fonts.mono },
              ]}
            >
              <Text style={[styles.nativePriceSymbol, { color: colors.outline }]}>SOL</Text>
              {` ${solPriceUsd}`}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.actionGrid}>
        {QUICK_ACTIONS.map((act) => (
          <Pressable
            key={act.key}
            testID={`wallet-action-${act.key}`}
            accessibilityRole="button"
            disabled={act.key === 'swap' && isOpening}
            onPress={() => (act.href ? router.push(act.href) : void openSwapPreview())}
            style={[
              styles.actionTile,
              {
                borderRadius: radius.lg,
                backgroundColor: act.primary ? colors.primaryContainer : 'rgba(52, 52, 62, 0.80)',
              },
              act.primary ? webGlow('0 0 18px rgba(183, 109, 255, 0.42)') : null,
            ]}
          >
            <View
              style={[
                styles.actionIconCircle,
                { borderRadius: radius.pill, backgroundColor: act.primary ? colors.primary : colors.primarySoft },
              ]}
            >
              <MaterialSymbol
                name={act.icon}
                size={20}
                color={act.primary ? colors.primaryForeground : colors.primary}
                filled={act.primary}
              />
            </View>
            <Text
              style={[
                styles.actionLabel,
                { color: act.primary ? colors.primaryForeground : colors.foreground, fontWeight: act.primary ? '700' : '500' },
              ]}
            >
              {t(`wallet.actions.${act.key}`)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heroCard: { borderWidth: 1, gap: 14, position: 'relative', overflow: 'hidden' },
  orbTopRight: { position: 'absolute', right: -36, top: -36, width: 170, height: 170, borderRadius: 999, backgroundColor: 'rgba(183, 109, 255, 0.20)' },
  orbBottomLeft: { position: 'absolute', left: -44, bottom: -44, width: 140, height: 140, borderRadius: 999, backgroundColor: 'rgba(49, 49, 192, 0.22)' },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, zIndex: 1 },
  heroLabelGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroLabel: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.7 },
  statusChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 3 },
  statusChipText: { fontSize: 11, fontWeight: '600' },
  heroBalanceRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, zIndex: 1 },
  historyPlaceholder: { width: 90, gap: 8, alignItems: 'center', paddingBottom: 4 },
  historyLine: { height: 1, width: 80 },
  historyText: { fontSize: 9 },
  heroBalanceCol: { flex: 1, gap: 3 },
  heroAmount: { fontSize: 32, fontWeight: '700', letterSpacing: -0.6 },
  heroSubnote: { fontSize: 10.5 },
  nativePriceSection: { borderTopWidth: 1, gap: 6, zIndex: 1 },
  nativePriceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nativePricePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 0,
  },
  nativePriceText: { fontSize: 12, fontWeight: '700', flexShrink: 1 },
  nativePriceSymbol: { fontSize: 11, fontWeight: '600' },
  actionGrid: { flexDirection: 'row', gap: 9, paddingTop: 4, zIndex: 1 },
  actionTile: { flex: 1, paddingVertical: 11, alignItems: 'center', justifyContent: 'center', gap: 6 },
  actionIconCircle: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontSize: 12 },
});
