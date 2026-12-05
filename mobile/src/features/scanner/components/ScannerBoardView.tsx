import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { MarketChain, ScannerMarketRegime } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { useWalletUiStore } from '@/features/wallet';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime } from '@/utils/format';
import type { ScannerStageFilter, ScannerStateFilter } from '../api/scannerApi';
import {
  useMarkAlertReadMutation,
  useMarkAllAlertsReadMutation,
  useScannerBoardQuery,
  useTriggerScanMutation,
} from '../hooks/useScannerData';
import { ScannerAlertsStrip } from './ScannerAlertsStrip';
import { ScannerBoardSummaryAndFilters } from './ScannerBoardSummaryAndFilters';
import { ScannerShadowReportModal } from './ScannerShadowReportModal';
import { ScannerSignalCard } from './ScannerSignalCard';
import { ScannerSignalDetailModal } from './ScannerSignalDetailModal';
import { scannerStyles as styles } from './scannerStyles';

export function ScannerBoardView() {
  const activeChain = useWalletUiStore((state) => state.activeChain);
  return <ScannerBoardContent key={activeChain} chain={activeChain} />;
}

function ScannerBoardContent({ chain }: { chain: MarketChain }) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const showToast = useWalletUiStore((state) => state.showToast);

  const [stateFilter, setStateFilter] = useState<ScannerStateFilter>('ALL');
  const [stageFilter, setStageFilter] = useState<ScannerStageFilter>('ALL');
  const [selectedSignalId, setSelectedSignalId] = useState<string | null>(null);
  const [shadowReportOpen, setShadowReportOpen] = useState(false);

  const boardQuery = useScannerBoardQuery(chain, stateFilter, stageFilter);
  const scanMutation = useTriggerScanMutation(chain);
  const markAlertReadMutation = useMarkAlertReadMutation(chain);
  const markAllReadMutation = useMarkAllAlertsReadMutation(chain);

  const handleScanNow = async () => {
    try {
      const res = await scanMutation.mutateAsync();
      if (res.status === 'FAILED') {
        showToast(t('scanner.toast.scanFailed'));
      } else if (res.status === 'PARTIAL') {
        showToast(t('scanner.toast.scanPartial', { universe: res.universeCount }));
      } else {
        showToast(
          t('scanner.toast.scanDone', {
            universe: res.universeCount,
            active: res.activeCount,
          }),
        );
      }
    } catch {
      showToast(t('scanner.toast.scanFailed'));
    }
  };

  if (boardQuery.isPending && !boardQuery.data) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="scanner-board-loading" />
      </View>
    );
  }

  const data = boardQuery.data;
  const regime: ScannerMarketRegime = data?.marketRegime ?? 'NORMAL';
  const regimeColor =
    regime === 'HOT' ? colors.emerald : regime === 'COLD' ? colors.amber : colors.primary;

  return (
    <View testID="scanner-board-view" style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: colors.surfaceLow,
                borderColor: colors.hairlinePrimary,
                borderRadius: radius.md,
              },
            ]}
          >
            <MaterialSymbol name="auto_mode" size={20} color={colors.primary} />
          </View>
          <View style={styles.titleCol}>
            <View style={styles.titleLine}>
              <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
                {t('scanner.title')}
              </Text>
              <View
                testID="scanner-regime-pill"
                style={[
                  styles.regimePill,
                  { borderColor: regimeColor, borderRadius: radius.pill },
                ]}
              >
                <Text style={[styles.regimeText, { color: regimeColor, fontFamily: fonts.mono }]}>
                  {t(`scanner.regime.${regime}`)}
                </Text>
              </View>
            </View>
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
              {t('scanner.subtitle')}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable
            testID="scanner-open-paper-btn"
            accessibilityRole="button"
            onPress={() => router.push('/paper')}
            style={[
              styles.scanBtn,
              {
                backgroundColor: colors.surfaceLow,
                borderWidth: 1,
                borderColor: colors.hairlinePrimary,
                borderRadius: radius.pill,
              },
            ]}
          >
            <Text style={[styles.scanBtnText, { color: colors.primary }]}>纸面</Text>
          </Pressable>
          <Pressable
            testID="scanner-trigger-btn"
            accessibilityRole="button"
            disabled={scanMutation.isPending}
            onPress={() => void handleScanNow()}
            style={[
              styles.scanBtn,
              {
                backgroundColor: colors.primary,
                borderRadius: radius.pill,
                opacity: scanMutation.isPending ? 0.65 : 1,
              },
            ]}
          >
            <MaterialSymbol name="sync" size={14} color={colors.primaryForeground} />
            <Text style={[styles.scanBtnText, { color: colors.primaryForeground }]}>
              {scanMutation.isPending ? t('scanner.scanning') : t('scanner.scanNow')}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.metaStrip}>
        <Text style={[styles.metaText, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
          {data?.lastScanAt
            ? `${t('scanner.lastScan', { time: formatRelativeTime(data.lastScanAt) })}${
                data.lastScanDurationMs !== null
                  ? ` · ${t('scanner.lastScanDuration', { sec: (data.lastScanDurationMs / 1000).toFixed(1) })}`
                  : ''
              } · ${t('scanner.retentionDays', { days: data.snapshotRetentionDays })}`
            : t('scanner.neverScanned')}
        </Text>
        <Text style={[styles.metaText, { color: colors.outline }]}>
          {t('scanner.readOnlyHint')}
        </Text>
      </View>

      {boardQuery.isError ? (
        <ErrorPanel error={boardQuery.error} onRetry={() => void boardQuery.refetch()} />
      ) : data ? (
        <>
          <ScannerAlertsStrip
            alerts={data.recentAlerts}
            unreadCount={data.unreadAlertCount}
            onSelectAlert={(alert) => {
              if (!alert.readAt) void markAlertReadMutation.mutateAsync(alert.id);
              setSelectedSignalId(alert.signalId);
            }}
            onMarkAllRead={() => void markAllReadMutation.mutateAsync()}
          />

          <ScannerBoardSummaryAndFilters
            data={data}
            stateFilter={stateFilter}
            stageFilter={stageFilter}
            onChangeState={setStateFilter}
            onChangeStage={setStageFilter}
            onOpenShadowReport={() => setShadowReportOpen(true)}
          />

          {data.items.length === 0 ? (
            <View
              testID="scanner-empty-state"
              style={[
                styles.emptyCard,
                {
                  backgroundColor: colors.surfaceLow,
                  borderColor: colors.hairline,
                  borderRadius: radius.lg,
                },
              ]}
            >
              <MaterialSymbol name="auto_mode" size={28} color={colors.primary} />
              <Text style={[styles.emptyTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
                {data.summary.totalTracked > 0
                  ? t('scanner.empty.filtered')
                  : t('scanner.empty.title')}
              </Text>
              <Text style={[styles.emptyBody, { color: colors.mutedForeground }]}>
                {t('scanner.empty.body')}
              </Text>
            </View>
          ) : (
            <View style={styles.feedList}>
              {data.items.map((item) => (
                <ScannerSignalCard
                  key={item.id}
                  item={item}
                  onInspectTrajectory={setSelectedSignalId}
                />
              ))}
            </View>
          )}
        </>
      ) : null}

      <ScannerSignalDetailModal
        signalId={selectedSignalId}
        onClose={() => setSelectedSignalId(null)}
      />

      <ScannerShadowReportModal
        chain={chain}
        open={shadowReportOpen}
        onClose={() => setShadowReportOpen(false)}
      />
    </View>
  );
}
