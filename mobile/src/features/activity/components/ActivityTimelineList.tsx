import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { AgentRun, WalletActivity } from '@snk/contracts';
import { ChainIcon, resolveChainIconKey } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useWalletUiStore } from '@/features/wallet';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime, shortAddress } from '@/utils/format';
import { copyText, explorerTxUrl, openExternalUrl } from '@/utils/platform';

type TimelineEntry =
  | { kind: 'tx'; ts: number; dateKey: string; tx: WalletActivity }
  | { kind: 'run'; ts: number; dateKey: string; run: AgentRun };

function bucketLabel(dateKey: string): { label: string; isToday: boolean } {
  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);
  const yesterdayKey = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  if (dateKey === todayKey) return { label: '今天 TODAY', isToday: true };
  if (dateKey === yesterdayKey) return { label: '昨天 YESTERDAY', isToday: false };
  return { label: dateKey || '历史 HISTORY', isToday: false };
}

function txIconMeta(type: string, colors: ReturnType<typeof useAppTheme>['colors']) {
  const upper = type.toUpperCase();
  if (upper.includes('MINT')) {
    return { icon: 'admin_panel_settings', bg: colors.tertiarySoft, fg: colors.tertiary };
  }
  if (upper.includes('TRADE') || upper.includes('SWAP')) {
    return { icon: 'swap_calls', bg: 'rgba(183, 109, 255, 0.20)', fg: colors.primary };
  }
  if (upper.includes('TRANSFER')) {
    return { icon: 'arrow_upward', bg: colors.surfaceHighest, fg: colors.primary };
  }
  return { icon: 'terminal', bg: colors.secondarySoft, fg: colors.secondary };
}

export function ActivityTimelineList({
  showWallet,
  showRuns,
  transactions,
  runs,
}: {
  showWallet: boolean;
  showRuns: boolean;
  transactions: WalletActivity[];
  runs: AgentRun[];
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const showToast = useWalletUiStore((state) => state.showToast);

  const entries: TimelineEntry[] = [];
  if (showWallet) {
    for (const tx of transactions) {
      const iso = tx.txTime ?? tx.fetchedAt;
      entries.push({ kind: 'tx', ts: Date.parse(iso) || 0, dateKey: iso.slice(0, 10), tx });
    }
  }
  if (showRuns) {
    for (const run of runs) {
      entries.push({
        kind: 'run',
        ts: Date.parse(run.startedAt) || 0,
        dateKey: run.startedAt.slice(0, 10),
        run,
      });
    }
  }
  entries.sort((a, b) => b.ts - a.ts);

  const grouped = new Map<string, TimelineEntry[]>();
  for (const entry of entries) {
    const key = entry.dateKey || 'UNKNOWN';
    const arr = grouped.get(key) ?? [];
    arr.push(entry);
    grouped.set(key, arr);
  }

  return (
    <View style={styles.groupsStack}>
      {Array.from(grouped.entries()).map(([dateKey, groupItems]) => {
        const header = bucketLabel(dateKey);
        return (
          <View key={dateKey} style={styles.groupBlock}>
            <View style={styles.groupHeader}>
              <Text
                style={[
                  styles.groupTitle,
                  { color: header.isToday ? colors.primary : colors.outline },
                ]}
              >
                {header.label} ({groupItems.length})
              </Text>
              <Text style={[styles.groupMeta, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                {header.isToday ? 'UTC+8' : dateKey}
              </Text>
            </View>

            <View style={styles.timelineStack}>
              {groupItems.map((entry) => {
                if (entry.kind === 'tx') {
                  const { tx } = entry;
                  const meta = txIconMeta(tx.type, colors);
                  const firstMove = tx.movements[0];
                  const txChain = resolveChainIconKey(tx.chainId);
                  return (
                    <View
                      key={`tx-${tx.id}`}
                      style={[
                        styles.itemCard,
                        { backgroundColor: colors.surfaceContainer, borderRadius: radius.lg },
                      ]}
                    >
                      <View style={styles.cardHeader}>
                        <View style={styles.cardLeft}>
                          <View style={[styles.iconBox, { backgroundColor: meta.bg, borderRadius: radius.md }]}>
                            <MaterialSymbol name={meta.icon} size={18} color={meta.fg} />
                          </View>
                          <View style={styles.textCol}>
                            <View style={styles.titleLine}>
                              <Text numberOfLines={1} style={[styles.cardTitle, { color: colors.foreground }]}>
                                {tx.type}
                              </Text>
                              <View style={[styles.chainBadge, { backgroundColor: colors.surfaceHighest, borderRadius: radius.sm }]}>
                                {txChain ? <ChainIcon chain={txChain} size={11} rounded /> : null}
                                <Text style={[styles.chainBadgeText, { color: colors.tertiary, fontFamily: fonts.mono }]}>
                                  {txChain === 'bsc' ? 'BNB' : txChain === 'solana' ? 'SOL' : `#${tx.chainId}`}
                                </Text>
                              </View>
                            </View>
                            <Text numberOfLines={1} style={[styles.cardSub, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                              {firstMove
                                ? `${firstMove.direction} ${firstMove.amount ?? ''} ${firstMove.symbol}`
                                : shortAddress(tx.walletAddress)}{' '}
                              · {formatRelativeTime(tx.txTime ?? tx.fetchedAt)}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.rightCol}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.primaryAmt,
                              tabularNumStyle,
                              { color: colors.tertiary, fontFamily: fonts.mono },
                            ]}
                          >
                            {firstMove?.amount ? `${firstMove.amount} ${firstMove.symbol}` : tx.source}
                          </Text>
                          <View style={styles.statusInline}>
                            <MaterialSymbol name="check_circle" size={12} color={colors.tertiary} />
                            <Text style={[styles.statusTag, { color: colors.tertiary }]}>{tx.status}</Text>
                          </View>
                        </View>
                      </View>

                      <View style={[styles.cardFooter, { borderTopColor: colors.hairline }]}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={async () => {
                            await copyText(tx.txHash);
                            showToast(t('shell.copied'));
                          }}
                        >
                          <Text style={[styles.hashText, { color: colors.outline, fontFamily: fonts.mono }]}>
                            Tx: <Text style={{ color: colors.foreground }}>{shortAddress(tx.txHash)}</Text> · {tx.source}
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void openExternalUrl(explorerTxUrl(tx.chainId, tx.txHash))}
                        >
                          <Text style={[styles.hashText, { color: colors.primary, fontFamily: fonts.mono }]}>
                            {t('activity.openExplorer')} ↗
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                }

                const { run } = entry;
                const failed = run.status === 'FAILED';
                return (
                  <View
                    key={`run-${run.id}`}
                    style={[
                      styles.itemCard,
                      { backgroundColor: colors.surfaceContainer, borderRadius: radius.lg },
                    ]}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.cardLeft}>
                        <View style={styles.aiIconWrap}>
                          <View
                            style={[
                              styles.iconBox,
                              { backgroundColor: 'rgba(183, 109, 255, 0.20)', borderRadius: radius.md },
                            ]}
                          >
                            <MaterialSymbol name="smart_toy" size={18} color={colors.primary} />
                          </View>
                          <View style={[styles.aiMiniBadge, { backgroundColor: colors.primary }]}>
                            <Text style={[styles.aiMiniText, { color: colors.primaryForeground }]}>AI</Text>
                          </View>
                        </View>
                        <View style={styles.textCol}>
                          <View style={styles.titleLine}>
                            <Text numberOfLines={1} style={[styles.cardTitle, { color: colors.foreground }]}>
                              {run.kind}
                            </Text>
                            <View style={[styles.chainBadge, { backgroundColor: colors.surfaceHighest, borderRadius: radius.sm }]}>
                              <Text style={[styles.chainBadgeText, { color: colors.secondary, fontFamily: fonts.mono }]}>
                                {run.trigger}
                              </Text>
                            </View>
                          </View>
                          <Text numberOfLines={1} style={[styles.cardSub, { color: colors.mutedForeground }]}>
                            {run.summary || run.errorMessage || shortAddress(run.id)} ·{' '}
                            {formatRelativeTime(run.startedAt)}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.rightCol}>
                        <View style={styles.statusInline}>
                          <MaterialSymbol
                            name={failed ? 'error' : 'verified'}
                            size={12}
                            color={failed ? colors.destructive : colors.emerald}
                          />
                          <Text
                            style={[
                              styles.statusTag,
                              { color: failed ? colors.destructive : colors.emerald, fontFamily: fonts.mono },
                            ]}
                          >
                            {run.status}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={[styles.cardFooter, { borderTopColor: colors.hairline }]}>
                      <Text style={[styles.hashText, { color: colors.outline, fontFamily: fonts.mono }]}>
                        Run: {shortAddress(run.id)}
                      </Text>
                      <Text style={[styles.hashText, { color: colors.secondary, fontFamily: fonts.mono }]}>
                        {run.errorCode ?? 'LOCAL_AGENT_RUN'}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  groupsStack: { gap: 12 },
  groupBlock: { gap: 6 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, paddingVertical: 2 },
  groupTitle: { fontSize: 11, fontWeight: '700', letterSpacing: 0.7 },
  groupMeta: { fontSize: 11 },
  timelineStack: { gap: 8 },
  itemCard: { padding: 11, gap: 8 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  aiIconWrap: { position: 'relative', width: 36, height: 36 },
  iconBox: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  aiMiniBadge: {
    position: 'absolute',
    bottom: -3,
    right: -3,
    width: 15,
    height: 15,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiMiniText: { fontSize: 7.5, fontWeight: '800' },
  textCol: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  chainBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 5, paddingVertical: 1 },
  chainBadgeText: { fontSize: 9.5, fontWeight: '600' },
  cardSub: { fontSize: 11 },
  rightCol: { alignItems: 'flex-end', gap: 2, flexShrink: 0, maxWidth: 125 },
  primaryAmt: { fontSize: 12.5, fontWeight: '700' },
  statusInline: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  statusTag: { fontSize: 10, fontWeight: '600' },
  cardFooter: { borderTopWidth: 1, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  hashText: { fontSize: 10, fontWeight: '500' },
});
