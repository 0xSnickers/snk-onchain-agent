import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { MarketChain, PaperStrategyMode } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { useWalletUiStore } from '@/features/wallet';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime, tokenUsd } from '@/utils/format';
import {
  usePaperAnalyticsQuery,
  usePaperClosePositionMutation,
  usePaperDashboardQuery,
  usePaperEvaluateMutation,
  usePaperResetMutation,
  usePaperUpdateConfigMutation,
} from '../hooks/usePaperData';
import { PaperConfigModal } from './PaperConfigModal';
import { PaperPositionTimelineModal } from './PaperPositionTimelineModal';

type PaperTab = 'positions' | 'trades' | 'analytics';

const STRATEGY_MODES: { key: PaperStrategyMode; label: string }[] = [
  { key: 'FUSION', label: '双引擎共振' },
  { key: 'SCANNER_ONLY', label: '扫链主导' },
  { key: 'RADAR_FIRST', label: '雷达先行' },
];

const fmtUsd = (v: number | null) =>
  v === null || !Number.isFinite(v) ? '—' : `$${v.toFixed(2)}`;

const fmtSignedUsd = (v: number | null) =>
  v === null || !Number.isFinite(v) ? '—' : `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(2)}`;

const fmtSignedPct = (v: number | null) =>
  v === null || !Number.isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;

export function PaperBoardView() {
  const activeChain = useWalletUiStore((state) => state.activeChain);
  return <PaperBoardContent key={activeChain} chain={activeChain} />;
}

function PaperBoardContent({ chain }: { chain: MarketChain }) {
  const { colors, fonts, radius } = useAppTheme();
  const showToast = useWalletUiStore((state) => state.showToast);

  const [tab, setTab] = useState<PaperTab>('positions');
  const [posScope, setPosScope] = useState<'open' | 'closed'>('open');
  const [configOpen, setConfigOpen] = useState(false);
  const [days, setDays] = useState<number>(7);
  const [timelinePosId, setTimelinePosId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!confirmReset) return;
    const timer = setTimeout(() => setConfirmReset(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmReset]);

  const dashboardQuery = usePaperDashboardQuery(chain);
  const analyticsQuery = usePaperAnalyticsQuery(chain, days, tab === 'analytics');
  const updateConfig = usePaperUpdateConfigMutation(chain);
  const evaluateMut = usePaperEvaluateMutation(chain);
  const closePosMut = usePaperClosePositionMutation(chain);
  const resetMut = usePaperResetMutation(chain);

  if (dashboardQuery.isPending && !dashboardQuery.data) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="paper-board-loading" />
      </View>
    );
  }

  const data = dashboardQuery.data;
  const p = data?.portfolio;

  const handleToggleEnabled = async () => {
    if (!p) return;
    try {
      await updateConfig.mutateAsync({ enabled: !p.enabled });
      showToast(!p.enabled ? '自动纸面交易已开启' : '自动纸面交易已暂停');
    } catch {
      showToast('更新纸面交易开关失败');
    }
  };

  const handleEvaluate = async () => {
    try {
      const res = await evaluateMut.mutateAsync();
      showToast(
        `评估完成：开仓 ${res.openedCount} / 平仓 ${res.closedCount} / 分批止盈 ${res.partialExitCount}`,
      );
    } catch {
      showToast('策略评估执行失败');
    }
  };

  const handleClosePos = async (id: string) => {
    try {
      await closePosMut.mutateAsync(id);
      showToast('已按实时价模拟平仓');
    } catch {
      showToast('模拟平仓失败');
    }
  };

  const handleReset = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    try {
      await resetMut.mutateAsync(p?.initialBalanceUsd ?? 1000);
      showToast('纸面账户已重置');
    } catch {
      showToast('重置纸面账户失败');
    }
  };

  const equityVals = (data?.equityCurve ?? []).map((pt) => pt.totalEquityUsd);
  const eqMin = equityVals.length > 0 ? Math.min(...equityVals) : 0;
  const eqMax = equityVals.length > 0 ? Math.max(...equityVals) : 1;
  const eqSpan = eqMax - eqMin;

  return (
    <View testID="paper-board-view" style={styles.container}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={[
              styles.backBtn,
              { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md },
            ]}
          >
            <MaterialSymbol name="chevron_left" size={18} color={colors.foreground} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
              自动纸面交易
            </Text>
            <Text numberOfLines={1} style={[styles.subtitle, { color: colors.mutedForeground }]}>
              扫链 + 雷达融合 · 盈亏归因
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            testID="paper-toggle-btn"
            accessibilityRole="button"
            disabled={updateConfig.isPending || !p}
            onPress={() => void handleToggleEnabled()}
            style={[
              styles.pillBtn,
              {
                backgroundColor: p?.enabled ? `${colors.emerald}22` : colors.surfaceLow,
                borderColor: p?.enabled ? colors.emerald : colors.hairline,
                borderRadius: radius.pill,
              },
            ]}
          >
            <Text
              style={[
                styles.pillBtnText,
                { color: p?.enabled ? colors.emerald : colors.mutedForeground },
              ]}
            >
              {p?.enabled ? '自动运行中' : '已暂停'}
            </Text>
          </Pressable>
          <Pressable
            testID="paper-eval-btn"
            accessibilityRole="button"
            disabled={evaluateMut.isPending}
            onPress={() => void handleEvaluate()}
            style={[
              styles.pillBtn,
              { backgroundColor: colors.primary, borderColor: colors.primary, borderRadius: radius.pill },
            ]}
          >
            <Text style={[styles.pillBtnText, { color: colors.primaryForeground }]}>
              {evaluateMut.isPending ? '评估中…' : '立即评估'}
            </Text>
          </Pressable>
        </View>
      </View>

      {dashboardQuery.isError ? (
        <ErrorPanel error={dashboardQuery.error} onRetry={() => void dashboardQuery.refetch()} />
      ) : data && p ? (
        <>
          {/* Portfolio KPI Summary */}
          <View
            style={[
              styles.kpiCard,
              { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg },
            ]}
          >
            <View style={styles.kpiTop}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={[styles.kpiLabel, { color: colors.mutedForeground }]}>
                  纸面总净值（初始 {fmtUsd(p.initialBalanceUsd)}）
                </Text>
                <Text numberOfLines={1} style={[styles.kpiEquity, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
                  {fmtUsd(p.totalEquityUsd)}
                </Text>
              </View>
              <View style={styles.kpiRight}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.kpiPnl,
                    tabularNumStyle,
                    { color: p.totalPnlUsd >= 0 ? colors.emerald : colors.destructive, fontFamily: fonts.mono },
                  ]}
                >
                  {fmtSignedUsd(p.totalPnlUsd)} ({fmtSignedPct(p.roiPct)})
                </Text>
                <Text numberOfLines={1} style={[styles.kpiMeta, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                  可用 {fmtUsd(p.cashUsd)} · 持仓 {fmtUsd(p.positionsValueUsd)}
                </Text>
              </View>
            </View>

            <View style={styles.kpiMetricsRow}>
              {[
                { label: '胜率', value: p.winRatePct !== null ? `${p.winRatePct.toFixed(1)}%` : '—', color: colors.primary },
                { label: '盈亏比', value: p.profitFactor !== null ? p.profitFactor.toFixed(2) : '—', color: colors.emerald },
                { label: '最大回撤', value: `-${p.maxDrawdownPct.toFixed(1)}%`, color: colors.destructive },
                { label: '摩擦损耗', value: fmtUsd(p.totalFrictionUsd), color: colors.amber },
              ].map((m) => (
                <View key={m.label} style={styles.kpiMetricBox}>
                  <Text numberOfLines={1} style={[styles.kpiMetricLabel, { color: colors.mutedForeground }]}>{m.label}</Text>
                  <Text numberOfLines={1} style={[styles.kpiMetricVal, tabularNumStyle, { color: m.color, fontFamily: fonts.mono }]}>
                    {m.value}
                  </Text>
                </View>
              ))}
            </View>

            {equityVals.length > 1 ? (
              <View style={styles.sparkRow}>
                {equityVals.slice(-24).map((val, idx) => {
                  const ratio = eqSpan <= 0 ? 0.5 : 0.15 + ((val - eqMin) / eqSpan) * 0.85;
                  return (
                    <View
                      key={idx}
                      style={[
                        styles.sparkBar,
                        {
                          height: `${Math.round(ratio * 100)}%`,
                          backgroundColor: val >= p.initialBalanceUsd ? colors.emerald : colors.destructive,
                        },
                      ]}
                    />
                  );
                })}
              </View>
            ) : null}
          </View>

          {/* Strategy Mode Selector + Reset */}
          <View style={styles.modeRow}>
            <View style={styles.modePills}>
              {STRATEGY_MODES.map((m) => {
                const selected = p.strategyMode === m.key;
                return (
                  <Pressable
                    key={m.key}
                    testID={`paper-mode-${m.key}`}
                    accessibilityRole="button"
                    onPress={() => void updateConfig.mutateAsync({ strategyMode: m.key })}
                    style={[
                      styles.modePill,
                      {
                        backgroundColor: selected ? colors.primary : colors.surfaceLow,
                        borderColor: selected ? colors.primary : colors.hairline,
                        borderRadius: radius.pill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modePillText,
                        { color: selected ? colors.primaryForeground : colors.mutedForeground },
                      ]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                testID="paper-config-btn"
                accessibilityRole="button"
                onPress={() => setConfigOpen(true)}
                hitSlop={6}
              >
                <Text style={[styles.resetText, { color: colors.primary }]}>参数</Text>
              </Pressable>
              <Pressable
                testID="paper-reset-btn"
                accessibilityRole="button"
                onPress={() => void handleReset()}
                hitSlop={6}
              >
                <Text style={[styles.resetText, { color: confirmReset ? colors.destructive : colors.mutedForeground }]}>{confirmReset ? '确认重置？' : '重置'}</Text>
              </Pressable>
            </View>
          </View>

          {/* Tabs */}
          <View
            style={[
              styles.tabBar,
              { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md },
            ]}
          >
            {(
              [
                { key: 'positions', label: `当前持仓 (${data.openPositions.length})` },
                { key: 'trades', label: `成交流水 (${data.recentTrades.length})` },
                { key: 'analytics', label: '收益归因' },
              ] as const
            ).map((item) => {
              const selected = tab === item.key;
              return (
                <Pressable
                  key={item.key}
                  testID={`paper-tab-${item.key}`}
                  accessibilityRole="button"
                  onPress={() => setTab(item.key)}
                  style={[
                    styles.tabBtn,
                    {
                      backgroundColor: selected ? colors.surfaceHigh : 'transparent',
                      borderColor: selected ? colors.hairlinePrimary : 'transparent',
                      borderRadius: radius.sm,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.tabText,
                      { color: selected ? colors.primary : colors.mutedForeground },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Tab Content */}
          {tab === 'positions' ? (
            <View style={styles.list}>
              <View style={styles.modePills}>
                {(
                  [
                    { key: 'open', label: `进行中 (${data.openPositions.length})` },
                    { key: 'closed', label: `已平仓 (${(data.closedPositions ?? []).length})` },
                  ] as const
                ).map((sc) => (
                  <Pressable
                    key={sc.key}
                    testID={`paper-pos-scope-${sc.key}`}
                    accessibilityRole="button"
                    onPress={() => setPosScope(sc.key)}
                    style={[
                      styles.modePill,
                      {
                        backgroundColor: posScope === sc.key ? colors.surfaceHigh : colors.surfaceLow,
                        borderColor: posScope === sc.key ? colors.hairlinePrimary : colors.hairline,
                        borderRadius: radius.pill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modePillText,
                        { color: posScope === sc.key ? colors.primary : colors.mutedForeground },
                      ]}
                    >
                      {sc.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {(posScope === 'open' ? data.openPositions : (data.closedPositions ?? [])).length === 0 ? (
                <View
                  style={[
                    styles.emptyBox,
                    { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg },
                  ]}
                >
                  <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                    {posScope === 'open'
                      ? '暂无进行中的纸面持仓。开启上方「自动运行」或点击「立即评估」开始模拟交易。'
                      : '暂无已平仓历史持仓。'}
                  </Text>
                </View>
              ) : (
                (posScope === 'open' ? data.openPositions : (data.closedPositions ?? [])).map((pos) => {
                  const pnlColor = pos.totalPnlUsd >= 0 ? colors.emerald : colors.destructive;
                  return (
                    <View
                      key={pos.id}
                      testID={`paper-pos-${pos.id}`}
                      style={[
                        styles.posCard,
                        {
                          backgroundColor: colors.surfaceLow,
                          borderColor: colors.hairline,
                          borderLeftColor: pnlColor,
                          borderRadius: radius.lg,
                        },
                      ]}
                    >
                      <View style={styles.posHeader}>
                        <View style={styles.posTitleRow}>
                          <Text style={[styles.posSymbol, { color: colors.foreground, fontFamily: fonts.heading }]}>
                            {pos.symbol}
                          </Text>
                          <Text style={[styles.sourceTag, { color: colors.primary, borderColor: colors.hairline, borderRadius: radius.pill }]}>
                            {pos.entrySource}
                          </Text>
                          {pos.partialExitTaken ? (
                            <Text style={[styles.sourceTag, { color: colors.emerald, borderColor: colors.emerald, borderRadius: radius.pill }]}>
                              TP1已兑现
                            </Text>
                          ) : null}
                        </View>
                        <Text style={[styles.posPnl, tabularNumStyle, { color: pnlColor, fontFamily: fonts.mono }]}>
                          {fmtSignedUsd(pos.totalPnlUsd)} ({fmtSignedPct(pos.pnlPct)})
                        </Text>
                      </View>

                      <Text style={[styles.posMeta, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                        成本 {tokenUsd(pos.entryPriceUsd)} · 现价 {tokenUsd(pos.currentPriceUsd)} · 市值 {fmtUsd(pos.currentValueUsd)}
                      </Text>

                      <View style={styles.posActions}>
                        <Pressable
                          testID={`paper-pos-timeline-${pos.id}`}
                          accessibilityRole="button"
                          onPress={() => setTimelinePosId(pos.id)}
                          style={[
                            styles.posBtn,
                            { backgroundColor: colors.surface, borderColor: colors.hairlinePrimary, borderRadius: radius.md },
                          ]}
                        >
                          <Text style={[styles.posBtnText, { color: colors.primary }]}>过程状态</Text>
                        </Pressable>
                        {pos.status === 'OPEN' ? (
                          <Pressable
                            testID={`paper-pos-close-${pos.id}`}
                            accessibilityRole="button"
                            onPress={() => void handleClosePos(pos.id)}
                            style={[
                              styles.posBtn,
                              { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.md },
                            ]}
                          >
                            <Text style={[styles.posBtnText, { color: colors.amber }]}>模拟平仓</Text>
                          </Pressable>
                        ) : pos.exitReason ? (
                          <View
                            style={[
                              styles.posBtn,
                              { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.md },
                            ]}
                          >
                            <Text style={[styles.posBtnText, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                              {pos.exitReason}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          ) : tab === 'trades' ? (
            data.recentTrades.length === 0 ? (
              <View
                style={[
                  styles.emptyBox,
                  { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg },
                ]}
              >
                <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                  暂无纸面成交流水
                </Text>
              </View>
            ) : (
              <View style={styles.list}>
                {data.recentTrades.map((tr) => {
                  const isBuy = tr.side === 'BUY';
                  const accent = isBuy ? colors.primary : (tr.realizedPnlUsd ?? 0) >= 0 ? colors.emerald : colors.destructive;
                  return (
                    <Pressable
                      key={tr.id}
                      accessibilityRole="button"
                      onPress={() => setTimelinePosId(tr.positionId)}
                      style={[
                        styles.tradeRow,
                        { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md },
                      ]}
                    >
                      <View style={styles.tradeTop}>
                        <Text style={[styles.tradeTitle, { color: accent, fontFamily: fonts.mono }]}>
                          [{isBuy ? '买入' : '卖出'}] {tr.symbol} · {fmtUsd(tr.grossUsd)}
                        </Text>
                        <Text style={[styles.tradeTime, { color: colors.outline, fontFamily: fonts.mono }]}>
                          {formatRelativeTime(tr.executedAt)} · 过程 ›
                        </Text>
                      </View>
                      <Text style={[styles.posMeta, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                        成交价 {tokenUsd(tr.priceUsd)} · 摩擦 {fmtUsd(tr.feeUsd + tr.slippageUsd + tr.gasUsd)}
                        {tr.realizedPnlUsd !== null ? ` · 盈亏 ${fmtSignedUsd(tr.realizedPnlUsd)}` : ''}
                      </Text>
                      <Text numberOfLines={1} style={[styles.tradeReason, { color: colors.mutedForeground }]}>
                        {tr.reason}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )
          ) : (
            <View style={styles.list}>
              <View style={styles.modePills}>
                {[7, 14, 30].map((d) => (
                  <Pressable
                    key={d}
                    accessibilityRole="button"
                    onPress={() => setDays(d)}
                    style={[
                      styles.modePill,
                      {
                        backgroundColor: days === d ? colors.primary : colors.surfaceLow,
                        borderColor: days === d ? colors.primary : colors.hairline,
                        borderRadius: radius.pill,
                      },
                    ]}
                  >
                    <Text style={[styles.modePillText, { color: days === d ? colors.primaryForeground : colors.mutedForeground }]}>
                      近 {d} 天
                    </Text>
                  </Pressable>
                ))}
              </View>

              {analyticsQuery.data ? (
                <>
                  <View
                    style={[
                      styles.analyticsCard,
                      { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg },
                    ]}
                  >
                    <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                      来源归因（双引擎共振 vs 扫链 vs 雷达）
                    </Text>
                    {analyticsQuery.data.bySource.map((row) => (
                      <View key={row.source} style={styles.attrRow}>
                        <Text style={[styles.attrKey, { color: colors.primary, fontFamily: fonts.mono }]}>
                          {row.source} ({row.closedCount})
                        </Text>
                        <Text style={[styles.posMeta, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
                          胜率 {row.winRatePct !== null ? `${row.winRatePct.toFixed(0)}%` : '—'} · 净盈亏 {fmtSignedUsd(row.totalPnlUsd)}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <View
                    style={[
                      styles.analyticsCard,
                      { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg },
                    ]}
                  >
                    <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                      退出原因分布
                    </Text>
                    {analyticsQuery.data.byExitReason.length === 0 ? (
                      <Text style={[styles.posMeta, { color: colors.mutedForeground }]}>
                        暂无已平仓样本
                      </Text>
                    ) : (
                      analyticsQuery.data.byExitReason.map((row) => (
                        <View key={row.reason} style={styles.attrRow}>
                          <Text style={[styles.attrKey, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                            {row.reason} ({row.count})
                          </Text>
                          <Text
                            style={[
                              styles.posMeta,
                              tabularNumStyle,
                              {
                                color: row.totalPnlUsd >= 0 ? colors.emerald : colors.destructive,
                                fontFamily: fonts.mono,
                              },
                            ]}
                          >
                            {fmtSignedUsd(row.totalPnlUsd)}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>
                </>
              ) : (
                <LoadingPanel />
              )}
            </View>
          )}
        </>
      ) : null}

      <PaperPositionTimelineModal
        positionId={timelinePosId}
        onClose={() => setTimelinePosId(null)}
      />

      {p ? (
        <PaperConfigModal
          open={configOpen}
          config={p.config}
          saving={updateConfig.isPending}
          onClose={() => setConfigOpen(false)}
          onSave={async (patch) => {
            await updateConfig.mutateAsync(patch);
            showToast('策略参数已更新');
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10, paddingBottom: 24 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  backBtn: { width: 32, height: 32, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 14.5, fontWeight: '700' },
  subtitle: { fontSize: 10 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  pillBtn: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4 },
  pillBtnText: { fontSize: 10.5, fontWeight: '700' },
  kpiCard: { borderWidth: 1, padding: 10, gap: 8 },
  kpiTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  kpiLabel: { fontSize: 10 },
  kpiEquity: { fontSize: 18, fontWeight: '800', marginTop: 2 },
  kpiRight: { alignItems: 'flex-end', gap: 2, flexShrink: 0, maxWidth: '54%' },
  kpiPnl: { fontSize: 12, fontWeight: '700' },
  kpiMeta: { fontSize: 9.5 },
  kpiMetricsRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  kpiMetricBox: { flex: 1, minWidth: 0, gap: 2 },
  kpiMetricLabel: { fontSize: 9.5 },
  kpiMetricVal: { fontSize: 11.5, fontWeight: '700' },
  sparkRow: { height: 24, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  sparkBar: { flex: 1, borderRadius: 2, minWidth: 3 },
  modeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' },
  modePills: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap', flexShrink: 1 },
  modePill: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3.5 },
  modePillText: { fontSize: 10.5, fontWeight: '600' },
  resetText: { fontSize: 10.5, fontWeight: '600' },
  tabBar: { flexDirection: 'row', borderWidth: 1, padding: 3, gap: 3 },
  tabBtn: { flex: 1, minWidth: 0, borderWidth: 1, paddingVertical: 5, paddingHorizontal: 4, alignItems: 'center' },
  tabText: { fontSize: 10.5, fontWeight: '700' },
  list: { gap: 8 },
  emptyBox: { borderWidth: 1, padding: 18, alignItems: 'center' },
  emptyText: { fontSize: 12, textAlign: 'center', lineHeight: 18 },
  posCard: { borderWidth: 1, borderLeftWidth: 3, padding: 10, gap: 6 },
  posHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  posTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
  posSymbol: { fontSize: 14, fontWeight: '700' },
  sourceTag: { fontSize: 9.5, fontWeight: '700', borderWidth: 1, paddingHorizontal: 6, paddingVertical: 1 },
  posPnl: { fontSize: 12.5, fontWeight: '700' },
  posMeta: { fontSize: 10.5 },
  posActions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  posBtn: { flex: 1, borderWidth: 1, paddingVertical: 6, alignItems: 'center' },
  posBtnText: { fontSize: 11.5, fontWeight: '700' },
  tradeRow: { borderWidth: 1, padding: 9, gap: 3 },
  tradeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tradeTitle: { fontSize: 11.5, fontWeight: '700' },
  tradeTime: { fontSize: 9.5 },
  tradeReason: { fontSize: 10.5 },
  analyticsCard: { borderWidth: 1, padding: 10, gap: 6 },
  sectionTitle: { fontSize: 12, fontWeight: '700' },
  attrRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  attrKey: { fontSize: 11, fontWeight: '700' },
});
