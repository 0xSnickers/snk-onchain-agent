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
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { useTokenSnapshotStore } from '@/features/market/store/tokenSnapshotStore';
import { useWalletUiStore } from '@/features/wallet';
import { tabularNumStyle, webGlass, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { compactUsd, formatRelativeTime, shortAddress, tokenUsd } from '@/utils/format';
import { copyText } from '@/utils/platform';
import { useScannerSignalDetailQuery } from '../hooks/useScannerData';

const webFixedOverlay: ViewStyle | null =
  Platform.OS === 'web'
    ? ({ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 } as unknown as ViewStyle)
    : null;

function SparkSeries({
  title,
  values,
  latestLabel,
  color,
}: {
  title: string;
  values: (number | null)[];
  latestLabel: string;
  color: string;
}) {
  const { colors, fonts, radius } = useAppTheme();
  const numeric = values.filter((v): v is number => v !== null && Number.isFinite(v));
  const min = numeric.length > 0 ? Math.min(...numeric) : 0;
  const max = numeric.length > 0 ? Math.max(...numeric) : 1;
  const span = max - min;

  return (
    <View
      style={[
        styles.sparkCard,
        { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md },
      ]}
    >
      <View style={styles.sparkHeader}>
        <Text style={[styles.sparkTitle, { color: colors.mutedForeground }]}>{title}</Text>
        <Text style={[styles.sparkVal, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
          {latestLabel}
        </Text>
      </View>
      <View style={styles.sparkBars}>
        {values.slice(-24).map((val, idx) => {
          const ratio =
            val === null || !Number.isFinite(val)
              ? 0.08
              : span <= 0
                ? 0.55
                : 0.16 + ((val - min) / span) * 0.84;
          return (
            <View
              key={idx}
              style={[
                styles.bar,
                {
                  height: `${Math.round(ratio * 100)}%`,
                  backgroundColor: val === null ? colors.hairline : color,
                },
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

export function ScannerSignalDetailModal({
  signalId,
  onClose,
}: {
  signalId: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const showToast = useWalletUiStore((state) => state.showToast);
  const detailQuery = useScannerSignalDetailQuery(signalId);

  if (!signalId) return null;
  const data = detailQuery.data;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, webFixedOverlay, { backgroundColor: colors.overlay }, webGlass(12)]}>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.backdropDismiss} />
        <View
          testID="scanner-detail-modal"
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
              <MaterialSymbol name="trending_up" size={18} color={colors.primary} />
              <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
                {data?.signal.symbol || t('scanner.detail.title')}
              </Text>
              {data ? (
                <Text style={[styles.badge, { color: colors.primary, fontFamily: fonts.mono }]}>
                  {t(`scanner.states.${data.signal.state}`)}
                </Text>
              ) : null}
            </View>
            <Pressable testID="scanner-detail-close" accessibilityRole="button" onPress={onClose} hitSlop={10}>
              <MaterialSymbol name="close" size={20} color={colors.mutedForeground} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {detailQuery.isPending && !data ? (
              <LoadingPanel testID="scanner-detail-loading" />
            ) : detailQuery.isError ? (
              <ErrorPanel error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
            ) : data ? (
              <>
                <View style={styles.actionRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={async () => {
                      const ok = await copyText(data.signal.tokenAddress);
                      showToast(ok ? t('shell.copied') : t('shell.copyFailed'));
                    }}
                    style={[
                      styles.actionChip,
                      { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.pill },
                    ]}
                  >
                    <MaterialSymbol name="content_copy" size={14} color={colors.mutedForeground} />
                    <Text style={[styles.actionText, { color: colors.foreground, fontFamily: fonts.mono }]}>
                      {shortAddress(data.signal.tokenAddress)}
                    </Text>
                  </Pressable>
                  <Pressable
                    testID="scanner-detail-open-chart"
                    accessibilityRole="button"
                    onPress={() => {
                      useTokenSnapshotStore.getState().remember({
                        chain: data.signal.chain,
                        address: data.signal.tokenAddress,
                        symbol: data.signal.symbol || shortAddress(data.signal.tokenAddress),
                        name: data.signal.name || data.signal.symbol || shortAddress(data.signal.tokenAddress),
                        imageUrl: data.signal.imageUrl,
                        platform: data.signal.platform,
                        priceUsd: data.signal.priceUsd !== null ? String(data.signal.priceUsd) : null,
                        changePercent: data.signal.change1hPercent,
                        volumeUsd: data.signal.volume1hUsd,
                        volumeWindow: '1h',
                        liquidityUsd: data.signal.liquidityUsd,
                        marketCapUsd: data.signal.marketCapUsd,
                        holders: data.signal.holders,
                        url: data.signal.url,
                      });
                      onClose();
                      router.push({
                        pathname: '/token/[chain]/[address]',
                        params: {
                          chain: data.signal.chain,
                          address: data.signal.tokenAddress,
                          symbol: data.signal.symbol,
                          name: data.signal.name,
                        },
                      });
                    }}
                    style={[
                      styles.actionChip,
                      { backgroundColor: colors.primary, borderColor: colors.primary, borderRadius: radius.pill },
                    ]}
                  >
                    <MaterialSymbol name="trending_up" size={14} color={colors.primaryForeground} />
                    <Text style={[styles.actionText, { color: colors.primaryForeground }]}>
                      {t('scanner.card.openChart')}
                    </Text>
                  </Pressable>
                </View>

                {data.snapshots.length === 0 ? (
                  <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                    {t('scanner.detail.noSnapshots')}
                  </Text>
                ) : (
                  <>
                    <SparkSeries
                      title={t('scanner.detail.priceSeries')}
                      values={data.snapshots.map((s) => s.priceUsd)}
                      latestLabel={tokenUsd(data.signal.priceUsd)}
                      color={colors.primary}
                    />
                    <SparkSeries
                      title={t('scanner.detail.volumeSeries')}
                      values={data.snapshots.map((s) => s.volume1hUsd)}
                      latestLabel={compactUsd(data.signal.volume1hUsd)}
                      color={colors.emerald}
                    />
                    <SparkSeries
                      title={t('scanner.detail.holdersSeries')}
                      values={data.snapshots.map((s) => s.holders)}
                      latestLabel={data.signal.holders != null ? String(data.signal.holders) : '—'}
                      color={colors.tertiary}
                    />

                    <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                      {t('scanner.detail.snapshotsTitle', { count: data.snapshots.length })}
                    </Text>
                    <View style={styles.snapList}>
                      {[...data.snapshots].reverse().slice(0, 12).map((snap) => (
                        <View
                          key={snap.id}
                          style={[
                            styles.snapRow,
                            {
                              backgroundColor: colors.surfaceLow,
                              borderColor: colors.hairline,
                              borderRadius: radius.md,
                            },
                          ]}
                        >
                          <View style={styles.snapTop}>
                            <Text style={[styles.snapTime, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                              {formatRelativeTime(snap.sampledAt)} · {snap.source}
                            </Text>
                            {snap.rankPosition !== null ? (
                              <Text style={[styles.snapMeta, { color: colors.primary, fontFamily: fonts.mono }]}>
                                {t('scanner.detail.rank', { rank: snap.rankPosition })}
                              </Text>
                            ) : null}
                          </View>
                          <Text style={[styles.snapValues, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
                            {tokenUsd(snap.priceUsd)} · Vol {compactUsd(snap.volume1hUsd)} · Liq {compactUsd(snap.liquidityUsd)}
                            {snap.holders !== null ? ` · H ${snap.holders}` : ''}
                            {snap.buys1h !== null && snap.sells1h !== null
                              ? ` · ${t('scanner.detail.buySell', { buys: snap.buys1h, sells: snap.sells1h })}`
                              : ''}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </>
                )}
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
  title: { fontSize: 16, fontWeight: '700' },
  badge: { fontSize: 11, fontWeight: '700' },
  body: { padding: 14, gap: 10, paddingBottom: 24 },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  actionChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1 },
  actionText: { fontSize: 11.5, fontWeight: '600' },
  sparkCard: { borderWidth: 1, padding: 10, gap: 8 },
  sparkHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sparkTitle: { fontSize: 11, fontWeight: '600' },
  sparkVal: { fontSize: 12, fontWeight: '700' },
  sparkBars: { height: 34, flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  bar: { flex: 1, borderRadius: 2, minWidth: 3 },
  sectionTitle: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  snapList: { gap: 6 },
  snapRow: { borderWidth: 1, padding: 8, gap: 3 },
  snapTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  snapTime: { fontSize: 10 },
  snapMeta: { fontSize: 10, fontWeight: '700' },
  snapValues: { fontSize: 10.5 },
  emptyText: { fontSize: 12, textAlign: 'center', paddingVertical: 16 },
});
