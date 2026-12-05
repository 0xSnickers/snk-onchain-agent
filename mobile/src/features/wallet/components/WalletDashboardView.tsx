import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { LoadingPanel } from '@/components/ui/StateBanner';
import { useAgentRunsQuery, useWalletActivityQuery } from '@/features/activity';
import { useAppTheme } from '@/theme/useAppTheme';
import { usd } from '@/utils/format';
import {
  useAgentConfigQuery,
  useMarketNativePricesQuery,
  useWalletHoldingsQuery,
  useWalletStatusQuery,
} from '../hooks/useWalletData';
import { useWalletUiStore } from '../store/walletUiStore';
import { resolveEffectiveConnectState } from '../utils/bawConnect';
import {
  buildWalletScopeForAddress,
  isHoldingsMatchingConnectedWallet,
  resolveConnectedAddressForChain,
} from '../utils/connectedWallet';
import { classifyNativePricesError, resolveOfficialNativePrices } from '../utils/nativePrices';
import { useHoldingsFreshness } from '../hooks/useHoldingsFreshness';
import { WalletAssetsSection } from './WalletAssetsSection';
import { WalletHeroCard } from './WalletHeroCard';
import { WalletRecentSection } from './WalletRecentSection';

export function WalletDashboardView() {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const activeChain = useWalletUiStore((state) => state.activeChain);
  const balanceHidden = useWalletUiStore((state) => state.balanceHidden);
  const toggleBalanceHidden = useWalletUiStore((state) => state.toggleBalanceHidden);
  const openSettingsSheet = useWalletUiStore((state) => state.openSettingsSheet);

  const statusQuery = useWalletStatusQuery();
  const effectiveState = resolveEffectiveConnectState(statusQuery.data);
  const isConnected = effectiveState === 'CONNECTED';
  const connectedEntry = resolveConnectedAddressForChain(statusQuery.data, activeChain);
  const connectedAddress = connectedEntry?.address;
  const connectedScope = connectedAddress
    ? buildWalletScopeForAddress(activeChain, connectedAddress)
    : undefined;

  const isStatusInitialLoading = statusQuery.isPending && !statusQuery.data;
  const holdingsEnabled = Boolean(isConnected && connectedAddress);
  const holdingsQuery = useWalletHoldingsQuery(holdingsEnabled, {
    chain: activeChain,
    scope: connectedScope,
  });
  const configQuery = useAgentConfigQuery();
  const activityQuery = useWalletActivityQuery('ALL', connectedScope, Boolean(isConnected && connectedScope));
  const runsQuery = useAgentRunsQuery(connectedScope, Boolean(isConnected && connectedScope));

  const holdingsMatched = isHoldingsMatchingConnectedWallet(
    holdingsQuery.data,
    statusQuery.data,
    activeChain,
  );
  const verifiedHoldings = holdingsMatched ? holdingsQuery.data : undefined;
  const holdingsPricesPreview = resolveOfficialNativePrices(verifiedHoldings, undefined);
  const holdingsAwaitingInitialResult =
    holdingsEnabled && holdingsQuery.isPending && !verifiedHoldings;
  const nativePricesEnabled =
    !isStatusInitialLoading &&
    !holdingsAwaitingInitialResult &&
    holdingsPricesPreview.needsPublicFallback;
  const nativePricesQuery = useMarketNativePricesQuery(nativePricesEnabled);

  const holdingsFreshness = useHoldingsFreshness(
    verifiedHoldings,
    Boolean(isConnected && connectedAddress && holdingsQuery.isError),
  );
  const holdingsMismatch = Boolean(
    isConnected && connectedAddress && holdingsQuery.isSuccess && holdingsQuery.data && !holdingsMatched,
  );

  const quotedValues = (verifiedHoldings?.assets ?? [])
    .map((asset) => (asset.valueUsd != null ? Number(asset.valueUsd) : NaN))
    .filter((val) => Number.isFinite(val));
  const totalUsd =
    verifiedHoldings && quotedValues.length > 0
      ? usd(quotedValues.reduce((acc, item) => acc + item, 0).toFixed(6))
      : '—';
  const publicNativePrices = nativePricesQuery.isError ? undefined : nativePricesQuery.data;
  const { bnbPriceUsd, solPriceUsd } = resolveOfficialNativePrices(
    verifiedHoldings,
    publicNativePrices,
  );
  const nativePricesErrorKind =
    nativePricesEnabled && nativePricesQuery.isError && (bnbPriceUsd === '—' || solPriceUsd === '—')
      ? classifyNativePricesError(nativePricesQuery.error)
      : null;

  const statusPillLabel = isConnected
    ? t('wallet.connectedPill')
    : effectiveState === 'WAITING' || effectiveState === 'CREATING' || effectiveState === 'VERIFIED'
      ? t('wallet.authorizingPill')
      : t('wallet.connectPill');

  if (isStatusInitialLoading) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="wallet-home-loading" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.greetingRow}>
        <View testID="wallet-greeting-left" style={styles.greetingLeft}>
          <Text numberOfLines={1} style={[styles.greetingText, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('wallet.greeting')}
          </Text>
        </View>
        <Pressable
          testID="wallet-connect-pill"
          accessibilityRole="button"
          onPress={() => router.push('/connect')}
          style={[
            styles.agentBadge,
            {
              backgroundColor: isConnected ? colors.emeraldContainer : 'rgba(41, 41, 51, 0.85)',
              borderRadius: radius.pill,
            },
          ]}
        >
          <MaterialSymbol
            name={isConnected ? 'verified_user' : 'qr_code_scanner'}
            size={14}
            color={isConnected ? colors.emerald : colors.primary}
            filled={isConnected}
          />
          <Text
            style={[
              styles.agentBadgeText,
              { color: isConnected ? colors.emerald : colors.primary, fontFamily: fonts.mono },
            ]}
          >
            {statusPillLabel}
          </Text>
        </Pressable>
      </View>

      <WalletHeroCard
        totalUsd={totalUsd}
        bnbPriceUsd={bnbPriceUsd}
        solPriceUsd={solPriceUsd}
        nativePricesErrorKind={nativePricesErrorKind}
        isRetryingNativePrices={nativePricesQuery.isFetching}
        onRetryNativePrices={() => void nativePricesQuery.refetch()}
        address={connectedAddress}
        isConnected={isConnected}
        effectiveState={effectiveState}
        hasHoldings={Boolean(verifiedHoldings)}
        activeChain={activeChain}
        balanceHidden={balanceHidden}
        onToggleHidden={toggleBalanceHidden}
      />

      <Pressable
        testID="wallet-shield-settings-btn"
        accessibilityRole="button"
        onPress={openSettingsSheet}
        style={[
          styles.shieldBar,
          {
            backgroundColor: colors.surfaceLow,
            borderColor: colors.hairlinePrimary,
            borderRadius: radius.lg,
            paddingHorizontal: spacing.md,
          },
        ]}
      >
        <View style={styles.shieldLeft}>
          <MaterialSymbol name="verified_user" size={18} color={colors.primary} filled />
          <Text style={[styles.shieldTitle, { color: colors.foreground }]}>{t('wallet.shieldRunning')}</Text>
          <Text numberOfLines={1} style={[styles.shieldMeta, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
            · {configQuery.data?.rpcConfigured ? t('wallet.shieldRpcReady') : t('wallet.shieldRpcMissing')}
          </Text>
        </View>
        <View style={styles.shieldRight}>
          <Text style={[styles.shieldCta, { color: colors.primary }]}>{t('wallet.shieldManage')}</Text>
          <MaterialSymbol name="chevron_right" size={15} color={colors.primary} />
        </View>
      </Pressable>

      <Pressable
        testID="wallet-activity-entry-btn"
        accessibilityRole="button"
        onPress={() => router.push('/activity')}
        style={[
          styles.shieldBar,
          {
            backgroundColor: colors.surfaceLow,
            borderColor: colors.hairline,
            borderRadius: radius.lg,
            paddingHorizontal: spacing.md,
          },
        ]}
      >
        <View style={styles.shieldLeft}>
          <MaterialSymbol name="receipt_long" size={18} color={colors.tertiary} />
          <Text style={[styles.shieldTitle, { color: colors.foreground }]}>{t('wallet.activityEntryTitle')}</Text>
          <Text numberOfLines={1} style={[styles.shieldMeta, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
            · {t('wallet.activityEntryMeta')}
          </Text>
        </View>
        <View style={styles.shieldRight}>
          <Text style={[styles.shieldCta, { color: colors.primary }]}>{t('wallet.activityEntryCta')}</Text>
          <MaterialSymbol name="chevron_right" size={15} color={colors.primary} />
        </View>
      </Pressable>

      <WalletAssetsSection
        isStatusPending={false}
        statusError={statusQuery.isError ? statusQuery.error : null}
        onRetryStatus={() => void statusQuery.refetch()}
        isConnected={isConnected}
        effectiveState={effectiveState}
        hasChainAddress={Boolean(connectedAddress)}
        activeChain={activeChain}
        holdings={verifiedHoldings}
        holdingsMismatch={holdingsMismatch}
        isPending={Boolean(isConnected && connectedAddress && !verifiedHoldings && holdingsQuery.isPending)}
        isError={Boolean(isConnected && connectedAddress && !verifiedHoldings && holdingsQuery.isError)}
        isStale={Boolean(isConnected && connectedAddress && verifiedHoldings && holdingsFreshness.isStale)}
        staleReason={holdingsFreshness.reason}
        isRefetching={Boolean(isConnected && connectedAddress && holdingsQuery.isFetching)}
        balanceHidden={balanceHidden}
        onRetry={() => void holdingsQuery.refetch()}
      />

      <WalletRecentSection
        isConnected={isConnected}
        transactions={isConnected ? (activityQuery.data?.items ?? []) : []}
        runs={isConnected ? (runsQuery.data?.items ?? []) : []}
        isPending={Boolean(isConnected && connectedScope && runsQuery.isPending && activityQuery.isPending)}
        isError={Boolean(isConnected && connectedScope && (runsQuery.isError || activityQuery.isError))}
        error={runsQuery.error ?? activityQuery.error}
        onRetry={() => {
          void runsQuery.refetch();
          void activityQuery.refetch();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, gap: 15 },
  greetingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 2 },
  greetingLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  greetingText: { fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  agentBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5 },
  agentBadgeText: { fontSize: 11, fontWeight: '600' },
  shieldBar: { height: 44, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shieldLeft: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  shieldTitle: { fontSize: 13, fontWeight: '500' },
  shieldMeta: { fontSize: 11, flexShrink: 1 },
  shieldRight: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  shieldCta: { fontSize: 11.5, fontWeight: '600' },
});
