import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import type { MarketChain } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { tabularNumStyle, webGlass, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { useScannerShadowReportQuery } from '../hooks/useScannerData';

const REPORT_WINDOWS = [1, 7, 14, 30] as const;

const webFixedOverlay: ViewStyle | null =
  Platform.OS === 'web'
    ? ({ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 } as unknown as ViewStyle)
    : null;

function fmtPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
}

function fmtSec(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  return (ms / 1000).toFixed(1);
}

export function ScannerShadowReportModal({
  chain,
  open,
  onClose,
}: {
  chain: MarketChain;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const [windowDays, setWindowDays] = useState<number>(7);
  const reportQuery = useScannerShadowReportQuery(chain, open, windowDays);

  if (!open) return null;
  const data = reportQuery.data;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, webFixedOverlay, { backgroundColor: colors.overlay }, webGlass(12)]}>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.backdropDismiss} />
        <View
          testID="scanner-shadow-report-modal"
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairlinePrimary,
              borderTopLeftRadius: radius.xxl,
              borderTopRightRadius: radius.xxl,
            },
            webGlow('0 -10px 40px rgba(0, 0, 0, 0.60)'),
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: colors.outlineVariant }]} />
          </View>
          <View style={[styles.header, { borderBottomColor: colors.hairline }]}>
            <View style={styles.headerLeft}>
              <MaterialSymbol name="military_tech" size={18} color={colors.primary} />
              <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
                {t('scanner.report.title', { days: data?.windowDays ?? windowDays })}
              </Text>
            </View>
            <Pressable testID="scanner-shadow-report-close" accessibilityRole="button" onPress={onClose} hitSlop={10}>
              <MaterialSymbol name="close" size={20} color={colors.mutedForeground} />
            </Pressable>
          </View>

          <View style={[styles.windowRail, { borderBottomColor: colors.hairline }]}>
            {REPORT_WINDOWS.map((d) => {
              const selected = windowDays === d;
              return (
                <Pressable
                  key={d}
                  testID={`scanner-report-window-${d}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setWindowDays(d)}
                  style={[
                    styles.windowPill,
                    {
                      backgroundColor: selected ? colors.primary : colors.surfaceLow,
                      borderColor: selected ? colors.primary : colors.hairline,
                      borderRadius: radius.pill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.windowPillText,
                      { color: selected ? colors.primaryForeground : colors.mutedForeground, fontFamily: fonts.mono },
                    ]}
                  >
                    {t('scanner.report.windowOption', { days: d })}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {reportQuery.isPending && !data ? (
              <LoadingPanel testID="scanner-shadow-report-loading" />
            ) : reportQuery.isError ? (
              <ErrorPanel error={reportQuery.error} onRetry={() => void reportQuery.refetch()} />
            ) : data ? (
              <>
                <View style={[styles.block, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md }]}>
                  <Text style={[styles.blockTitle, { color: colors.foreground }]}>
                    {t('scanner.report.healthTitle')}
                  </Text>
                  <Text style={[styles.meta, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                    {t('scanner.report.runsLatency', {
                      runs: data.health.runCount,
                      avg: fmtSec(data.health.avgDurationMs),
                      p95: fmtSec(data.health.p95DurationMs),
                    })}
                  </Text>
                  <Text style={[styles.meta, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                    {t('scanner.report.regimes', {
                      hot: data.health.regimeCounts.HOT,
                      normal: data.health.regimeCounts.NORMAL,
                      cold: data.health.regimeCounts.COLD,
                    })}
                  </Text>
                  {data.avgInvalidationProtectionPct != null ? (
                    <Text style={[styles.meta, tabularNumStyle, { color: colors.emerald, fontFamily: fonts.mono }]}>
                      {t('scanner.report.invalidationProtection', {
                        pct: fmtPct(data.avgInvalidationProtectionPct),
                      })}
                    </Text>
                  ) : null}
                  {data.health.sourceReliability.map((src) => (
                    <Text key={src.source} style={[styles.meta, { color: src.failCount > 0 ? colors.amber : colors.emerald, fontFamily: fonts.mono }]}>
                      • {src.source}: {src.okCount}/{src.total} OK
                    </Text>
                  ))}
                </View>

                <View style={[styles.block, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md }]}>
                  <Text style={[styles.blockTitle, { color: colors.foreground }]}>
                    {t('scanner.report.tierTitle')}
                  </Text>
                  {data.tierLift.map((row) => (
                    <View key={row.bucket} style={styles.tierRow}>
                      <Text style={[styles.tierName, { color: colors.primary, fontFamily: fonts.mono }]}>
                        {row.bucket} ({row.count})
                      </Text>
                      <Text style={[styles.meta, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
                        Win15 {fmtPct(row.winRate15Pct)} · MFE {fmtPct(row.avgMfePercent)} · MAE {fmtPct(row.avgMaePercent)}
                      </Text>
                    </View>
                  ))}
                </View>

                {data.gateFunnel.length > 0 ? (
                  <View style={[styles.block, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md }]}>
                    <Text style={[styles.blockTitle, { color: colors.foreground }]}>
                      {t('scanner.report.gateTitle')}
                    </Text>
                    {data.gateFunnel.map((g) => (
                      <Text key={g.code} style={[styles.meta, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                        • {g.code}: FAIL {g.failCount} / UNKNOWN {g.unknownCount}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {data.topWinners.length > 0 ? (
                  <View style={[styles.block, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md }]}>
                    <Text style={[styles.blockTitle, { color: colors.emerald }]}>
                      {t('scanner.report.winnersTitle')}
                    </Text>
                    {data.topWinners.map((c) => (
                      <Text key={c.id} style={[styles.meta, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
                        • {c.symbol} [{c.tier}] · MFE {fmtPct(c.mfePercent)} / MAE {fmtPct(c.maePercent)}
                      </Text>
                    ))}
                  </View>
                ) : (
                  <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                    {t('scanner.report.emptyCases')}
                  </Text>
                )}

                {data.topDrawdowns.length > 0 ? (
                  <View style={[styles.block, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md }]}>
                    <Text style={[styles.blockTitle, { color: colors.destructive }]}>
                      {t('scanner.report.drawdownsTitle')}
                    </Text>
                    {data.topDrawdowns.map((c) => (
                      <Text key={c.id} style={[styles.meta, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
                        • {c.symbol} [{c.state}] · MAE {fmtPct(c.maePercent)}{c.invalidationReason ? ` · ${c.invalidationReason}` : ''}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdropDismiss: { flex: 1, width: '100%' },
  sheet: { width: '100%', maxWidth: 430, maxHeight: '88%', borderTopWidth: 1, overflow: 'hidden' },
  handleWrap: { alignItems: 'center', paddingTop: 10, paddingBottom: 4 },
  handle: { width: 36, height: 3.5, borderRadius: 999 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '700' },
  windowRail: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1 },
  windowPill: { paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1 },
  windowPillText: { fontSize: 11, fontWeight: '700' },
  body: { padding: 14, gap: 10, paddingBottom: 24 },
  block: { borderWidth: 1, padding: 10, gap: 5 },
  blockTitle: { fontSize: 12, fontWeight: '700' },
  tierRow: { gap: 2, paddingVertical: 2 },
  tierName: { fontSize: 11, fontWeight: '700' },
  meta: { fontSize: 10.5, lineHeight: 15 },
  emptyText: { fontSize: 12, textAlign: 'center', paddingVertical: 8 },
});
