import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { AgentRun, WalletActivity } from '@snk/contracts';
import { isAppApiError } from '@/core/http/apiError';
import { ChainIcon, resolveChainIconKey } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime, shortAddress } from '@/utils/format';

interface WalletRecentSectionProps {
  isConnected: boolean;
  transactions: WalletActivity[];
  runs: AgentRun[];
  isPending: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
}

export function WalletRecentSection({
  isConnected,
  transactions,
  runs,
  isPending,
  isError,
  error,
  onRetry,
}: WalletRecentSectionProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const isUnknownScope = isAppApiError(error) && error.code === 'WALLET_SCOPE_UNKNOWN';

  return (
    <View style={styles.sectionBlock}>
      <View style={styles.sectionHeader}>
        <View testID="wallet-recent-header-left" style={styles.recentHeaderLeft}>
          <Text style={[styles.sectionTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('wallet.recentActivity')}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/activity')}
          style={styles.allBtn}
        >
          <Text style={[styles.ctaText, { color: colors.primary }]}>{t('wallet.viewAll')}</Text>
          <MaterialSymbol name="arrow_forward" size={14} color={colors.primary} />
        </Pressable>
      </View>

      {!isConnected ? (
        <EmptyPanel message={t('wallet.connectForActivity')} />
      ) : isPending ? (
        <LoadingPanel testID="wallet-recent-loading" />
      ) : isError && !isUnknownScope ? (
        <ErrorPanel error={error} onRetry={onRetry} />
      ) : transactions.length === 0 && runs.length === 0 ? (
        <EmptyPanel message={t('wallet.noActivity')} />
      ) : (
        <View style={styles.recentStack}>
          {transactions.slice(0, 2).map((tx) => {
            const firstMove = tx.movements[0];
            const txChain = resolveChainIconKey(tx.chainId);
            return (
              <Pressable
                key={tx.id}
                onPress={() => router.push('/activity')}
                style={[
                  styles.recentCard,
                  { backgroundColor: colors.surfaceLow, borderRadius: radius.lg, padding: spacing.md },
                ]}
              >
                <View style={styles.recentTop}>
                  <View style={styles.recentLeft}>
                    <View
                      style={[
                        styles.recentIconWrap,
                        { backgroundColor: colors.tertiarySoft, borderRadius: radius.pill },
                      ]}
                    >
                      <MaterialSymbol name="receipt_long" size={18} color={colors.tertiary} />
                    </View>
                    <View style={styles.recentTextCol}>
                      <Text numberOfLines={1} style={[styles.recentTitle, { color: colors.foreground }]}>
                        {tx.type} · {tx.source}
                      </Text>
                      <Text numberOfLines={1} style={[styles.recentSub, { color: colors.mutedForeground }]}>
                        {firstMove
                          ? `${firstMove.direction} ${firstMove.amount ?? ''} ${firstMove.symbol}`
                          : shortAddress(tx.walletAddress)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.recentRight}>
                    <Text
                      style={[
                        styles.recentMetric,
                        tabularNumStyle,
                        { color: colors.emerald, fontFamily: fonts.mono },
                      ]}
                    >
                      {tx.status}
                    </Text>
                    <Text style={[styles.recentTime, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                      {formatRelativeTime(tx.txTime ?? tx.fetchedAt)}
                    </Text>
                  </View>
                </View>
                <View style={[styles.recentFooter, { borderTopColor: colors.hairlinePrimary }]}>
                  <Text style={[styles.recentTx, { color: colors.primary, fontFamily: fonts.mono }]}>
                    Tx: {shortAddress(tx.txHash)}
                  </Text>
                  <View style={styles.chainInline}>
                    {txChain ? <ChainIcon chain={txChain} size={12} rounded /> : null}
                    <Text style={[styles.recentTime, { color: colors.emerald, fontFamily: fonts.mono }]}>
                      {txChain === 'bsc' ? 'BSC' : txChain === 'solana' ? 'SOL' : `Chain #${tx.chainId}`}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })}

          {runs.slice(0, 2).map((run) => (
            <Pressable
              key={run.id}
              onPress={() => router.push('/activity')}
              style={[
                styles.recentCard,
                { backgroundColor: colors.surfaceLow, borderRadius: radius.lg, padding: spacing.md },
              ]}
            >
              <View style={styles.recentTop}>
                <View style={styles.recentLeft}>
                  <View
                    style={[
                      styles.recentIconWrap,
                      { backgroundColor: colors.secondarySoft, borderRadius: radius.pill },
                    ]}
                  >
                    <MaterialSymbol name="smart_toy" size={18} color={colors.secondary} />
                  </View>
                  <View style={styles.recentTextCol}>
                    <Text numberOfLines={1} style={[styles.recentTitle, { color: colors.foreground }]}>
                      {run.kind}
                    </Text>
                    <Text numberOfLines={1} style={[styles.recentSub, { color: colors.mutedForeground }]}>
                      {run.summary || shortAddress(run.id)}
                    </Text>
                  </View>
                </View>
                <View style={styles.recentRight}>
                  <Text
                    style={[
                      styles.recentMetric,
                      {
                        color: run.status === 'FAILED' ? colors.destructive : colors.emerald,
                        fontFamily: fonts.mono,
                      },
                    ]}
                  >
                    {run.status}
                  </Text>
                  <Text style={[styles.recentTime, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                    {formatRelativeTime(run.startedAt)}
                  </Text>
                </View>
              </View>
              <View style={[styles.recentFooter, { borderTopColor: colors.hairlinePrimary }]}>
                <Text style={[styles.recentTx, { color: colors.primary, fontFamily: fonts.mono }]}>
                  Run: {shortAddress(run.id)} · {run.trigger}
                </Text>
                <Text style={[styles.recentTime, { color: colors.outline, fontFamily: fonts.mono }]}>
                  Agent Run
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionBlock: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recentHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 19, fontWeight: '600', letterSpacing: -0.3 },
  allBtn: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  ctaText: { fontSize: 11.5, fontWeight: '600' },
  recentStack: { gap: 8 },
  recentCard: { gap: 8 },
  recentTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  recentLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  recentIconWrap: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  recentTextCol: { flex: 1, gap: 2 },
  recentTitle: { fontSize: 13, fontWeight: '600' },
  recentSub: { fontSize: 11 },
  recentRight: { alignItems: 'flex-end', gap: 2 },
  recentMetric: { fontSize: 12.5, fontWeight: '700' },
  recentTime: { fontSize: 10 },
  recentFooter: { borderTopWidth: 1, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chainInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  recentTx: { fontSize: 10.5, fontWeight: '500' },
});
