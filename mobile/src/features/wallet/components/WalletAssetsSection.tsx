import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { MarketChain, WalletHoldings } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { useAppTheme } from '@/theme/useAppTheme';
import type { EffectiveConnectState } from '../utils/bawConnect';
import type { HoldingsStaleReason } from '../utils/holdingsFreshness';
import { WalletConnectPromptCard } from './WalletConnectPromptCard';
import { WalletHoldingAssetRow } from './WalletHoldingAssetRow';
import { WalletHoldingsStaleStrip } from './WalletHoldingsStaleStrip';
import { walletAssetStyles as styles } from './walletAssetStyles';

interface WalletAssetsSectionProps {
  isStatusPending: boolean;
  statusError: unknown;
  onRetryStatus: () => void;
  isConnected: boolean;
  effectiveState: EffectiveConnectState;
  hasChainAddress: boolean;
  activeChain: MarketChain;
  holdings: WalletHoldings | undefined;
  holdingsMismatch: boolean;
  isPending: boolean;
  isError: boolean;
  isStale?: boolean;
  staleReason?: HoldingsStaleReason;
  isRefetching?: boolean;
  balanceHidden: boolean;
  onRetry: () => void;
}

export function WalletAssetsSection({
  isStatusPending,
  statusError,
  onRetryStatus,
  isConnected,
  effectiveState,
  hasChainAddress,
  activeChain,
  holdings,
  holdingsMismatch,
  isPending,
  isError,
  isStale = false,
  staleReason = null,
  isRefetching = false,
  balanceHidden,
  onRetry,
}: WalletAssetsSectionProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const { colors, fonts, radius, spacing } = useAppTheme();
  const chainLabel = activeChain === 'solana' ? 'Solana' : 'BSC';

  return (
    <View style={styles.sectionBlock}>
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
          {t('wallet.myAssets')}
        </Text>
        {isConnected && (holdings?.assets.length ?? 0) > 3 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => setExpanded((value) => !value)}
            style={styles.allBtn}
          >
            <Text style={[styles.sectionCta, { color: colors.primary }]}>
              {expanded ? t('wallet.collapseAssets') : t('wallet.viewAll')}
            </Text>
            <MaterialSymbol name="chevron_right" size={14} color={colors.primary} />
          </Pressable>
        ) : null}
      </View>

      {isStatusPending ? (
        <LoadingPanel testID="wallet-assets-loading" />
      ) : statusError ? (
        <ErrorPanel error={statusError} onRetry={onRetryStatus} />
      ) : !isConnected ? (
        <WalletConnectPromptCard
          testID="wallet-unconnected-card"
          ctaTestID="wallet-connect-cta"
          effectiveState={effectiveState}
        />
      ) : !hasChainAddress ? (
        <EmptyPanel message={t('wallet.noChainAddressBody', { chain: chainLabel })} />
      ) : !holdings && isPending ? (
        <LoadingPanel testID="wallet-assets-loading" />
      ) : holdingsMismatch ? (
        <View
          testID="wallet-holdings-mismatch"
          style={[
            styles.ledgerCard,
            {
              backgroundColor: colors.surfaceLow,
              borderColor: 'rgba(246, 190, 22, 0.38)',
              borderRadius: radius.xl,
              padding: spacing.lg,
            },
          ]}
        >
          <View style={styles.ledgerHead}>
            <View style={[styles.ledgerIcon, { backgroundColor: colors.tertiarySoft, borderRadius: radius.md }]}>
              <MaterialSymbol name="warning" size={16} color={colors.tertiary} />
            </View>
            <View style={styles.ledgerHeadText}>
              <Text style={[styles.ledgerTitle, { color: colors.tertiary, fontFamily: fonts.heading }]}>
                {t('wallet.holdingsMismatchTitle')}
              </Text>
              <Text style={[styles.ledgerCode, { color: colors.outline, fontFamily: fonts.mono }]}>
                HOLDINGS_SOURCE_MISMATCH
              </Text>
            </View>
          </View>
          <Text style={[styles.ledgerBody, { color: colors.mutedForeground }]}>
            {t('wallet.holdingsMismatchBody')}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={[styles.inlineCta, { backgroundColor: colors.primarySoft, borderRadius: radius.pill }]}
          >
            <Text style={[styles.inlineCtaText, { color: colors.primary }]}>{t('common.retry')}</Text>
            <MaterialSymbol name="sync" size={13} color={colors.primary} />
          </Pressable>
        </View>
      ) : !holdings && isError ? (
        <View
          testID="wallet-holdings-error"
          accessibilityRole="alert"
          style={[
            styles.ledgerCard,
            {
              backgroundColor: colors.surfaceLow,
              borderColor: colors.hairline,
              borderRadius: radius.xl,
              padding: spacing.lg,
            },
          ]}
        >
          <View style={styles.ledgerHead}>
            <View style={[styles.ledgerIcon, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
              <MaterialSymbol name="sync" size={16} color={colors.primary} />
            </View>
            <View style={styles.ledgerHeadText}>
              <Text style={[styles.ledgerTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
                {t('wallet.holdingsErrorTitle')}
              </Text>
            </View>
          </View>
          <Text style={[styles.ledgerBody, { color: colors.mutedForeground }]}>
            {t('wallet.holdingsErrorBody')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.retry')}
            onPress={onRetry}
            style={[styles.inlineCta, { backgroundColor: colors.primarySoft, borderRadius: radius.pill }]}
          >
            <Text style={[styles.inlineCtaText, { color: colors.primary }]}>{t('common.retry')}</Text>
            <MaterialSymbol name="sync" size={13} color={colors.primary} />
          </Pressable>
        </View>
      ) : (
        <View style={styles.assetStack}>
          <WalletHoldingsStaleStrip
            visible={Boolean(holdings && isStale)}
            reason={staleReason}
            fetchedAt={holdings?.fetchedAt}
            isRefetching={isRefetching}
            onRetry={onRetry}
          />
          {holdings && holdings.failures.length > 0 ? (
            <View
              style={[
                styles.warnStrip,
                {
                  backgroundColor: colors.amberContainer,
                  borderColor: 'rgba(246, 190, 22, 0.35)',
                  borderRadius: radius.md,
                },
              ]}
            >
              <MaterialSymbol name="warning" size={14} color={colors.tertiary} />
              <Text style={[styles.warnText, { color: colors.tertiary }]}>
                {t('wallet.partialFailure', { count: holdings.failures.length })}
              </Text>
            </View>
          ) : null}

          {(holdings?.assets ?? []).length === 0 ? (
            <EmptyPanel message={t('common.empty')} />
          ) : (
            holdings?.assets.slice(0, expanded ? undefined : 3).map((asset) => (
              <WalletHoldingAssetRow
                key={`${asset.kind}-${asset.contractAddress ?? asset.symbol}`}
                asset={asset}
                activeChain={activeChain}
                holdingsSource={holdings?.source}
                holdingsChainId={holdings?.chainId}
                balanceHidden={balanceHidden}
              />
            ))
          )}
        </View>
      )}
    </View>
  );
}
