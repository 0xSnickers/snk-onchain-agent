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
import type { PaperTimelineStepStatus } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { tabularNumStyle, webGlass, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime } from '@/utils/format';
import { usePaperTimelineQuery } from '../hooks/usePaperData';

const webFixedOverlay: ViewStyle | null =
  Platform.OS === 'web'
    ? ({ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 } as unknown as ViewStyle)
    : null;

const STATUS_BADGE_TEXT: Record<PaperTimelineStepStatus, string> = {
  COMPLETED: '已完成',
  ACTIVE: '⚡ 进行中',
  ALERT: '⚠ 风控触发',
  PENDING: '待触发',
};

export function PaperPositionTimelineModal({
  positionId,
  onClose,
}: {
  positionId: string | null;
  onClose: () => void;
}) {
  const { colors, fonts, radius } = useAppTheme();
  const query = usePaperTimelineQuery(positionId);

  if (!positionId) return null;
  const data = query.data;

  const statusColor = (status: PaperTimelineStepStatus): string => {
    if (status === 'COMPLETED') return colors.emerald;
    if (status === 'ACTIVE') return colors.amber;
    if (status === 'ALERT') return colors.destructive;
    return colors.outline;
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          styles.backdrop,
          webFixedOverlay,
          { backgroundColor: colors.overlay },
          webGlass(12),
        ]}
      >
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.backdropDismiss} />
        <View
          testID="paper-timeline-modal"
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairlinePrimary,
              borderTopLeftRadius: radius.xxl,
              borderTopRightRadius: radius.xxl,
            },
            webGlow('0 -10px 40px rgba(0, 0, 0, 0.65)'),
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: colors.outlineVariant }]} />
          </View>

          <View style={[styles.header, { borderBottomColor: colors.hairline }]}>
            <View style={styles.headerLeft}>
              <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
                {data ? `${data.position.symbol} 交易过程状态` : '纸面交易过程状态'}
              </Text>
              {data ? (
                <Text style={[styles.subtitle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                  来源：{data.position.entrySource} · 链：{data.position.chain.toUpperCase()}
                </Text>
              ) : null}
            </View>
            <Pressable testID="paper-timeline-close" accessibilityRole="button" onPress={onClose} hitSlop={10}>
              <MaterialSymbol name="close" size={20} color={colors.mutedForeground} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {query.isPending && !data ? (
              <LoadingPanel testID="paper-timeline-loading" />
            ) : query.isError ? (
              <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />
            ) : data ? (
              <>
                {/* Top Overall Progress Card matching vertical stepper design */}
                <View
                  testID="paper-timeline-summary"
                  style={[
                    styles.summaryCard,
                    {
                      backgroundColor: colors.surfaceLow,
                      borderColor: colors.hairline,
                      borderRadius: radius.lg,
                    },
                  ]}
                >
                  {(() => {
                    const ringColor =
                      data.counts.alert > 0
                        ? colors.destructive
                        : data.counts.active > 0
                          ? colors.amber
                          : colors.emerald;
                    return (
                      <View style={[styles.ringBox, { borderColor: ringColor }]}>
                        <Text
                          style={[
                            styles.ringPct,
                            tabularNumStyle,
                            { color: ringColor, fontFamily: fonts.mono },
                          ]}
                        >
                          {data.progressPct}%
                        </Text>
                      </View>
                    );
                  })()}

                  <View style={styles.summaryRight}>
                    <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                      整体执行进度
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.summaryHeadline,
                        {
                          color: data.counts.alert > 0 ? colors.destructive : colors.amber,
                          fontFamily: fonts.heading,
                        },
                      ]}
                    >
                      ⚡ {data.currentStageTitle}
                    </Text>

                    <View style={[styles.barTrack, { backgroundColor: colors.surfaceHigh }]}>
                      {data.counts.completed > 0 ? (
                        <View
                          style={[
                            styles.barSeg,
                            { flex: data.counts.completed, backgroundColor: colors.emerald },
                          ]}
                        />
                      ) : null}
                      {data.counts.active > 0 ? (
                        <View
                          style={[
                            styles.barSeg,
                            { flex: data.counts.active, backgroundColor: colors.amber },
                          ]}
                        />
                      ) : null}
                      {data.counts.alert > 0 ? (
                        <View
                          style={[
                            styles.barSeg,
                            { flex: data.counts.alert, backgroundColor: colors.destructive },
                          ]}
                        />
                      ) : null}
                      {data.counts.pending > 0 ? (
                        <View
                          style={[
                            styles.barSeg,
                            { flex: data.counts.pending, backgroundColor: 'transparent' },
                          ]}
                        />
                      ) : null}
                    </View>

                    <View style={styles.legendRow}>
                      {[
                        { label: `已完成 ${data.counts.completed}`, color: colors.emerald },
                        { label: `进行中 ${data.counts.active}`, color: colors.amber },
                        { label: `风控 ${data.counts.alert}`, color: colors.destructive },
                        { label: `待触发 ${data.counts.pending}`, color: colors.outline },
                      ].map((item) => (
                        <View key={item.label} style={styles.legendItem}>
                          <View style={[styles.legendDot, { backgroundColor: item.color }]} />
                          <Text style={[styles.legendText, { color: colors.mutedForeground }]}>
                            {item.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                </View>

                {/* Vertical Stepper Timeline */}
                <View style={styles.timelineWrap}>
                  {data.steps.map((step, idx) => {
                    const accent = statusColor(step.status);
                    const isLast = idx === data.steps.length - 1;
                    const isDimmed = step.status === 'PENDING';

                    return (
                      <View key={step.code} testID={`paper-step-${step.code}`} style={styles.stepRow}>
                        <View style={styles.railCol}>
                          <View
                            style={[
                              styles.nodeCircle,
                              {
                                borderColor: accent,
                                backgroundColor:
                                  step.status === 'ACTIVE'
                                    ? `${colors.amber}22`
                                    : step.status === 'ALERT'
                                      ? `${colors.destructive}22`
                                      : step.status === 'COMPLETED'
                                        ? `${colors.emerald}18`
                                        : colors.surfaceLow,
                              },
                            ]}
                          >
                            <Text style={[styles.nodeSymbol, { color: accent, fontFamily: fonts.mono }]}>
                              {step.status === 'COMPLETED'
                                ? '✓'
                                : step.status === 'ALERT'
                                  ? '!'
                                  : String(step.stepNumber)}
                            </Text>
                          </View>
                          {!isLast ? (
                            <View
                              style={[
                                styles.railLine,
                                {
                                  backgroundColor:
                                    step.status === 'COMPLETED' ? colors.emerald : colors.hairline,
                                },
                              ]}
                            />
                          ) : null}
                        </View>

                        <View
                          style={[
                            styles.stepCard,
                            {
                              backgroundColor: colors.surfaceLow,
                              borderColor: colors.hairline,
                              borderLeftColor: accent,
                              borderRadius: radius.lg,
                              opacity: isDimmed ? 0.62 : 1,
                            },
                          ]}
                        >
                          <View style={styles.stepHeader}>
                            <Text
                              numberOfLines={1}
                              style={[styles.stepTitle, { color: colors.foreground, fontFamily: fonts.heading }]}
                            >
                              {step.title}
                            </Text>
                            <View
                              style={[
                                styles.statusPill,
                                {
                                  borderColor: accent,
                                  backgroundColor: `${accent}18`,
                                  borderRadius: radius.pill,
                                },
                              ]}
                            >
                              <Text style={[styles.statusPillText, { color: accent }]}>
                                {STATUS_BADGE_TEXT[step.status]}
                              </Text>
                            </View>
                          </View>

                          {step.timestamp || step.metaLabel ? (
                            <Text
                              numberOfLines={1}
                              style={[styles.stepMeta, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}
                            >
                              {step.timestamp ? formatRelativeTime(step.timestamp) : ''}
                              {step.timestamp && step.metaLabel ? ' · ' : ''}
                              {step.metaLabel ?? ''}
                            </Text>
                          ) : null}

                          <Text style={[styles.stepDesc, { color: colors.mutedForeground }]}>
                            {step.description}
                          </Text>

                          {step.calloutText ? (
                            <View
                              style={[
                                styles.calloutBox,
                                {
                                  borderColor: accent,
                                  backgroundColor: `${accent}16`,
                                  borderRadius: radius.md,
                                },
                              ]}
                            >
                              <Text style={[styles.calloutText, { color: accent, fontFamily: fonts.mono }]}>
                                {step.status === 'ALERT' ? '⚠ ' : '● '}
                                {step.calloutText}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
                </View>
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
  sheet: { width: '100%', maxWidth: 430, maxHeight: '90%', borderTopWidth: 1, overflow: 'hidden' },
  handleWrap: { alignItems: 'center', paddingTop: 10, paddingBottom: 4 },
  handle: { width: 36, height: 3.5, borderRadius: 999 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  headerLeft: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 14.5, fontWeight: '700' },
  subtitle: { fontSize: 10.5 },
  body: { padding: 14, gap: 14, paddingBottom: 28 },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    padding: 12,
  },
  ringBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringPct: { fontSize: 11.5, fontWeight: '800' },
  summaryRight: { flex: 1, minWidth: 0, gap: 5 },
  summaryLabel: { fontSize: 10.5, fontWeight: '600' },
  summaryHeadline: { fontSize: 12, fontWeight: '700' },
  barTrack: {
    height: 5,
    borderRadius: 999,
    flexDirection: 'row',
    overflow: 'hidden',
    gap: 1,
  },
  barSeg: { height: '100%' },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 6, height: 6, borderRadius: 999 },
  legendText: { fontSize: 10 },
  timelineWrap: { gap: 0 },
  stepRow: { flexDirection: 'row', gap: 10 },
  railCol: { width: 28, alignItems: 'center' },
  nodeCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeSymbol: { fontSize: 11, fontWeight: '800' },
  railLine: { width: 2, flex: 1, minHeight: 16, marginVertical: 3 },
  stepCard: {
    flex: 1,
    borderWidth: 1,
    borderLeftWidth: 3,
    padding: 10,
    gap: 5,
    marginBottom: 10,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stepTitle: { fontSize: 12, fontWeight: '700', flex: 1, minWidth: 0 },
  statusPill: { borderWidth: 1, paddingHorizontal: 7, paddingVertical: 2 },
  statusPillText: { fontSize: 9.5, fontWeight: '700' },
  stepMeta: { fontSize: 10 },
  stepDesc: { fontSize: 10.5, lineHeight: 15 },
  calloutBox: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 6, marginTop: 2 },
  calloutText: { fontSize: 10.5, fontWeight: '600', lineHeight: 15 },
});
