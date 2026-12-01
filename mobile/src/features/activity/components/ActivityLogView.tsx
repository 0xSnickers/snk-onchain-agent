import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { resolveChainIconKey } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import {
  buildWalletScopeForAddress,
  resolveConnectedAddressForChain,
  resolveEffectiveConnectState,
  useWalletStatusQuery,
  useWalletUiStore,
  WalletConnectPromptCard,
} from '@/features/wallet';
import { useAppTheme } from '@/theme/useAppTheme';
import { copyText, exportCsvOnWeb } from '@/utils/platform';
import type { ActivityTypeFilter } from '../api/activityApi';
import {
  useAgentRunsQuery,
  useTriggerScanMutation,
  useWalletActivityQuery,
} from '../hooks/useActivityData';
import {
  ActivityFilterControls,
  type ActivitySourceTab,
} from './ActivityFilterControls';
import { activityLogStyles as styles } from './activityLogStyles';
import { ActivityMetricsRow } from './ActivityMetricsRow';
import { ActivityTimelineList } from './ActivityTimelineList';

export function ActivityLogView() {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const activeChain = useWalletUiStore((state) => state.activeChain);
  const showToast = useWalletUiStore((state) => state.showToast);

  const statusQuery = useWalletStatusQuery();
  const effectiveState = resolveEffectiveConnectState(statusQuery.data);
  const isConnected = effectiveState === 'CONNECTED';
  const connectedAddress = resolveConnectedAddressForChain(statusQuery.data, activeChain)?.address;
  const connectedScope = connectedAddress
    ? buildWalletScopeForAddress(activeChain, connectedAddress)
    : undefined;
  const hasConnectedScope = Boolean(isConnected && connectedScope);
  const chainLabel = activeChain === 'solana' ? 'Solana' : 'BSC';

  const [sourceTab, setSourceTab] = useState<ActivitySourceTab>('all');
  const [typeFilter, setTypeFilter] = useState<ActivityTypeFilter>('ALL');
  const [showFilters, setShowFilters] = useState(false);
  const [keyword, setKeyword] = useState('');

  const showWalletSection = sourceTab !== 'runs';
  const showRunsSection = sourceTab !== 'wallet';

  const activityQuery = useWalletActivityQuery(
    typeFilter,
    connectedScope,
    hasConnectedScope && showWalletSection,
  );
  const runsQuery = useAgentRunsQuery(connectedScope, hasConnectedScope && showRunsSection);
  const scanMutation = useTriggerScanMutation();

  const q = keyword.trim().toLowerCase();
  const filteredTx = hasConnectedScope
    ? (activityQuery.data?.items ?? []).filter((tx) => {
        if (resolveChainIconKey(tx.chainId) !== activeChain) {
          return false;
        }
        if (!q) return true;
        const symbols = tx.movements.map((m) => `${m.symbol} ${m.tokenAddress}`).join(' ');
        return `${tx.txHash} ${tx.type} ${tx.source} ${symbols}`.toLowerCase().includes(q);
      })
    : [];

  const filteredRuns =
    hasConnectedScope && showRunsSection
      ? (runsQuery.data?.items ?? []).filter((run) => {
          if (!q) return true;
          return `${run.id} ${run.kind} ${run.status} ${run.summary} ${run.errorCode ?? ''}`
            .toLowerCase()
            .includes(q);
        })
      : [];

  const handleExportCsv = async () => {
    const rows: string[] = ['kind,id_or_tx,chain_id,status,source,timestamp'];
    if (showWalletSection) {
      for (const tx of filteredTx) {
        rows.push(`LEDGER,${tx.txHash},${tx.chainId},${tx.status},${tx.source},${tx.txTime ?? tx.fetchedAt}`);
      }
    }
    if (showRunsSection) {
      for (const run of filteredRuns) {
        rows.push(`AGENT_RUN,${run.id},,${run.status},${run.kind},${run.startedAt}`);
      }
    }
    const count = rows.length - 1;
    if (count <= 0) {
      showToast(t('activity.exportEmpty'));
      return;
    }
    const csv = rows.join('\n');
    if (!exportCsvOnWeb('snk-onchain-audit.csv', csv)) await copyText(csv);
    showToast(t('activity.exportSuccess', { count }));
  };

  const isEmpty =
    hasConnectedScope &&
    (showWalletSection ? filteredTx.length === 0 : true) &&
    (showRunsSection ? filteredRuns.length === 0 : true) &&
    (!showWalletSection || activityQuery.isSuccess) &&
    (!showRunsSection || runsQuery.isSuccess);

  const emptyMessage =
    sourceTab === 'wallet' ? t('activity.chainEmptyWallet') : t('activity.emptyList');

  const isInitialLoading =
    (statusQuery.isPending && !statusQuery.data) ||
    (hasConnectedScope &&
      !q &&
      ((showWalletSection && activityQuery.isPending && !activityQuery.data) ||
        (showRunsSection && runsQuery.isPending && !runsQuery.data)) &&
      (!showWalletSection || !activityQuery.data) &&
      (!showRunsSection || !runsQuery.data));

  if (isInitialLoading) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="activity-page-loading" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header Title & CSV Export Pill */}
      <View style={styles.headerRow}>
        <View style={styles.headerTextCol}>
          <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('activity.title')}
          </Text>
          <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{t('activity.subtitle')}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => void handleExportCsv()}
          style={[
            styles.exportBtn,
            { backgroundColor: 'rgba(41, 41, 51, 0.92)', borderRadius: radius.pill },
          ]}
        >
          <MaterialSymbol name="file_download" size={15} color={colors.primary} />
          <Text style={[styles.exportText, { color: colors.primary, fontFamily: fonts.mono }]}>
            {t('activity.exportCsv')}
          </Text>
        </Pressable>
      </View>

      {/* Search Bar with Inline Filter Toggle */}
      <View
        style={[
          styles.searchWrap,
          { backgroundColor: colors.surfaceLow, borderRadius: radius.lg },
        ]}
      >
        <MaterialSymbol name="search" size={18} color={colors.outline} />
        <TextInput
          accessibilityLabel={t('activity.searchPlaceholder')}
          value={keyword}
          onChangeText={setKeyword}
          placeholder={t('activity.searchPlaceholder')}
          placeholderTextColor={colors.outline}
          style={[styles.searchInput, { color: colors.foreground }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="toggle-type-filters"
          onPress={() => setShowFilters((prev) => !prev)}
          hitSlop={6}
          style={styles.tuneIconBtn}
        >
          <MaterialSymbol
            name="tune"
            size={16}
            color={showFilters || typeFilter !== 'ALL' ? colors.primary : colors.outline}
          />
        </Pressable>
      </View>

      <ActivityFilterControls
        sourceTab={sourceTab}
        onChangeSource={setSourceTab}
        typeFilter={typeFilter}
        onChangeType={setTypeFilter}
        showTypeFilters={showFilters}
      />

      {/* 2-Column Telemetry Metrics Box (binance_agentic_2 style) */}
      <ActivityMetricsRow
        hasConnectedScope={hasConnectedScope}
        showRunsSection={showRunsSection}
        showWalletSection={showWalletSection}
        runsReady={runsQuery.isSuccess}
        txReady={activityQuery.isSuccess}
        runCount={filteredRuns.length}
        txCount={filteredTx.length}
      />

      {statusQuery.isError ? (
        <ErrorPanel error={statusQuery.error} onRetry={() => void statusQuery.refetch()} />
      ) : !isConnected ? (
        <WalletConnectPromptCard
          testID="activity-unconnected-card"
          ctaTestID="activity-connect-cta"
          effectiveState={effectiveState}
          description={t('wallet.connectForActivity')}
        />
      ) : !connectedScope ? (
        <EmptyPanel message={t('wallet.noChainAddressBody', { chain: chainLabel })} />
      ) : (
        <>
          {(showWalletSection && activityQuery.isPending) ||
          (showRunsSection && runsQuery.isPending) ? (
            <LoadingPanel variant="page" testID="activity-list-loading" />
          ) : null}
          {showWalletSection && activityQuery.isError ? (
            <ErrorPanel error={activityQuery.error} onRetry={() => void activityQuery.refetch()} />
          ) : null}
          {showRunsSection && runsQuery.isError ? (
            <ErrorPanel error={runsQuery.error} onRetry={() => void runsQuery.refetch()} />
          ) : null}

          {isEmpty ? (
            <EmptyPanel message={emptyMessage} />
          ) : (
            <ActivityTimelineList
              showWallet={showWalletSection}
              showRuns={showRunsSection}
              transactions={filteredTx}
              runs={filteredRuns}
            />
          )}
        </>
      )}

      {/* Bottom Audit & Read-Only Scan Bar */}
      <View style={[styles.bottomUtilBar, { backgroundColor: colors.surfaceLow, borderRadius: radius.lg }]}>
        <View style={styles.utilLeft}>
          <View style={[styles.utilIcon, { backgroundColor: 'rgba(183, 109, 255, 0.20)', borderRadius: radius.sm }]}>
            <MaterialSymbol name="public" size={14} color={colors.primary} />
          </View>
          <Text numberOfLines={2} style={[styles.boundaryHint, { color: colors.mutedForeground }]}>
            {t('activity.boundaryNote')}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={scanMutation.isPending || !isConnected}
          onPress={() => {
            scanMutation.mutate(undefined, {
              onSuccess: (res) => showToast(t('activity.scanDone', { status: res.status })),
              onError: (err) => showToast(err instanceof Error ? err.message : 'Scan failed'),
            });
          }}
          style={[styles.scanBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.md }]}
        >
          <Text style={[styles.scanBtnText, { color: colors.primary }]}>
            {scanMutation.isPending ? t('activity.scanning') : t('activity.scanNow')}
          </Text>
          <MaterialSymbol name="sync" size={12} color={colors.primary} />
        </Pressable>
      </View>
    </View>
  );
}

