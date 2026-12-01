import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { LaunchStage } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { useSniperBoardQuery } from '@/features/sniper';
import { useWalletUiStore } from '@/features/wallet';
import { webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime } from '@/utils/format';
import {
  useAgentLaunchesQuery,
  useMarketSearchQuery,
  useTrendingTokensQuery,
} from '../hooks/useMarketData';
import {
  mapAgentLaunches,
  mapSearchPairs,
  mapSniperTargets,
  mapTrendingTokens,
} from '../utils/marketMappers';
import { useTokenSnapshotStore } from '../store/tokenSnapshotStore';
import { MarketStatsBar } from './MarketStatsBar';
import { MarketTokenCard, type UnifiedTokenItem } from './MarketTokenCard';

type FeedMode = 'trending' | 'launches' | 'sniper';

const MODE_META: { key: FeedMode; icon: string; colorKey: 'primary' | 'tertiary' | 'emerald' }[] = [
  { key: 'trending', icon: 'local_fire_department', colorKey: 'primary' },
  { key: 'launches', icon: 'monetization_on', colorKey: 'tertiary' },
  { key: 'sniper', icon: 'shield', colorKey: 'emerald' },
];

export function MarketFeedView() {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const activeChain = useWalletUiStore((state) => state.activeChain);
  const openQuickBuy = useWalletUiStore((state) => state.openQuickBuy);
  const rememberSnapshot = useTokenSnapshotStore((state) => state.remember);

  const [mode, setMode] = useState<FeedMode>('trending');
  const [stageFilter, setStageFilter] = useState<'ALL' | LaunchStage>('ALL');
  const [searchText, setSearchText] = useState('');

  const isSearching = searchText.trim().length > 0;
  const trendingQuery = useTrendingTokensQuery(activeChain, mode === 'trending' && !isSearching);
  const searchQuery = useMarketSearchQuery(searchText, activeChain);
  const launchesQuery = useAgentLaunchesQuery(mode === 'launches' && !isSearching);
  const sniperQuery = useSniperBoardQuery(mode === 'sniper' && !isSearching);

  const items = isSearching
    ? mapSearchPairs(searchQuery.data, activeChain)
    : mode === 'launches'
      ? mapAgentLaunches(launchesQuery.data, stageFilter)
      : mode === 'sniper'
        ? mapSniperTargets(sniperQuery.data)
        : mapTrendingTokens(trendingQuery.data);

  const activeQuery = isSearching
    ? searchQuery
    : mode === 'launches'
      ? launchesQuery
      : mode === 'sniper'
        ? sniperQuery
        : trendingQuery;

  const fetchedAt = isSearching
    ? searchQuery.data?.fetchedAt
    : mode === 'launches'
      ? launchesQuery.data?.fetchedAt
      : mode === 'sniper'
        ? sniperQuery.data?.fetchedAt
        : trendingQuery.data?.fetchedAt;

  const gainersCount = items.filter((item) => (item.changePercent ?? 0) > 0).length;
  const volumes = items.flatMap((item) => item.volumeUsd == null ? [] : [item.volumeUsd]);
  const maxVol = volumes.length ? Math.max(...volumes) : null;
  const launchSources = launchesQuery.data?.sources ?? [];
  const failedLaunchSources = launchSources.filter((s) => s.status === 'ERROR');
  const armedCount = (sniperQuery.data?.targets ?? []).filter((x) =>
    ['THRESHOLD', 'ARMED', 'AWAITING_CONFIRM'].includes(x.status),
  ).length;
  const activeWindow = isSearching || mode === 'launches' ? '24H' : '1H';

  const handleOpenChart = (item: UnifiedTokenItem) => {
    rememberSnapshot(item);
    router.push({
      pathname: '/token/[chain]/[address]',
      params: { chain: item.chain, address: item.address },
    });
  };

  if (!isSearching && mode === 'trending' && trendingQuery.isPending && !trendingQuery.data) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="market-page-loading" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <View style={styles.titleLeft}>
          <Text style={[styles.pageTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('market.title')}
          </Text>
          <View
            style={[
              styles.enginePill,
              { backgroundColor: colors.primarySoft, borderColor: 'rgba(221, 183, 255, 0.28)', borderRadius: radius.sm },
              webGlow('0 0 12px rgba(221, 183, 255, 0.22)'),
            ]}
          >
            <View style={[styles.pulseDot, { backgroundColor: colors.primary }]} />
            <Text style={[styles.engineText, { color: colors.primary }]}>
              {mode === 'launches' ? t('market.launchpadBadge') : mode === 'sniper' ? t('market.sniperBadge') : t('market.engineBadge')}
            </Text>
          </View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('market.refreshFeed')} disabled={activeQuery.isFetching} onPress={() => void activeQuery.refetch()} style={[styles.latencyChip, { backgroundColor: 'rgba(41, 41, 51, 0.72)', borderColor: colors.hairline, borderRadius: radius.sm }]}>
          <MaterialSymbol name="speed" size={13} color={colors.tertiary} />
          <Text style={[styles.latencyText, { color: colors.tertiary, fontFamily: fonts.mono }]}>
            {formatRelativeTime(fetchedAt, t('market.sourceLatency'))}
          </Text>
        </Pressable>
      </View>

      <View style={styles.toolbarRow}>
        <View style={[styles.windowGroup, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md }]}>
          <Text numberOfLines={1} style={[styles.windowText, { color: colors.primary, fontFamily: fonts.mono }]}>
            {t('market.sampleWindow', { window: activeWindow })}
          </Text>
        </View>

        <View
          testID="market-search-bar"
          style={[styles.searchBar, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md }]}
        >
          <MaterialSymbol name="search" size={14} color={colors.outline} />
          <TextInput
            accessibilityLabel={t('market.searchPlaceholder')}
            value={searchText}
            onChangeText={setSearchText}
            placeholder={t('market.searchPlaceholder')}
            placeholderTextColor={colors.outline}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
          {isSearching ? (
            <Pressable onPress={() => setSearchText('')}>
              <Text style={[styles.clearText, { color: colors.primary }]}>{t('market.clearSearch')}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        testID="market-pill-rail"
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.pillRailScroll}
        contentContainerStyle={styles.pillRail}
      >
        {MODE_META.map((item) => {
          const selected = !isSearching && mode === item.key;
          const iconTint = selected ? colors.primaryForeground : colors[item.colorKey];
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              onPress={() => {
                setSearchText('');
                setMode(item.key);
              }}
              style={[
                styles.modePill,
                { borderRadius: radius.pill, backgroundColor: selected ? colors.primary : colors.surfaceContainer, borderColor: selected ? colors.primary : colors.hairline },
                selected ? webGlow('0 0 12px rgba(221, 183, 255, 0.36)') : null,
              ]}
            >
              <MaterialSymbol name={item.icon} size={12} color={iconTint} />
              <Text numberOfLines={1} style={[styles.modePillText, { color: selected ? colors.primaryForeground : colors.mutedForeground }]}>
                {t(`market.modes.${item.key}`)}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          testID="market-smart-money-pill"
          accessibilityRole="button"
          onPress={() => router.push('/watch')}
          style={[
            styles.modePill,
            {
              borderRadius: radius.pill,
              backgroundColor: colors.surfaceContainer,
              borderColor: 'rgba(192, 193, 255, 0.30)',
            },
          ]}
        >
          <MaterialSymbol name="visibility" size={12} color={colors.secondary} />
          <Text numberOfLines={1} style={[styles.modePillText, { color: colors.secondary }]}>{t('market.modes.radar')}</Text>
          <MaterialSymbol name="arrow_outward" size={11} color={colors.secondary} />
        </Pressable>
      </ScrollView>

      {mode === 'launches' && !isSearching ? (
        <View style={styles.stageRow}>
          {(['ALL', 'NEW', 'FINALIZING', 'MIGRATED'] as const).map((stage) => {
            const active = stageFilter === stage;
            return (
              <Pressable
                key={stage}
                onPress={() => setStageFilter(stage)}
                style={[
                  styles.stageBtn,
                  { borderRadius: radius.md, backgroundColor: active ? colors.primarySoft : colors.surfaceLow, borderColor: active ? 'rgba(221, 183, 255, 0.38)' : colors.hairline },
                ]}
              >
                <Text style={[styles.stageBtnText, { color: active ? colors.primary : colors.outline, fontFamily: fonts.mono }]}>
                  {t(`market.stages.${stage}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <MarketStatsBar
        mode={mode}
        isSuccess={activeQuery.isSuccess}
        sampleCount={items.length}
        gainersCount={gainersCount}
        measuredChangeCount={items.filter((item) => item.changePercent != null).length}
        maxVol={maxVol}
        healthyLaunchSources={launchSources.filter((s) => s.status === 'OK').length}
        totalLaunchSources={launchSources.length}
        armedTargetsCount={armedCount}
      />

      {mode === 'launches' &&
        failedLaunchSources.map((src) => (
          <View key={src.source} style={[styles.sourceWarn, { backgroundColor: colors.amberContainer, borderColor: 'rgba(246, 190, 22, 0.35)', borderRadius: radius.md }]}>
            <Text style={[styles.sourceWarnText, { color: colors.tertiary }]}>
              {t('market.card.sourceError', { source: src.source, message: src.error?.message ?? src.error?.code ?? 'ERROR' })}
            </Text>
          </View>
        ))}

      {activeQuery.isPending ? (
        <LoadingPanel variant="page" testID="market-feed-loading" />
      ) : activeQuery.isError ? (
        <ErrorPanel error={activeQuery.error} onRetry={() => void activeQuery.refetch()} />
      ) : items.length === 0 ? (
        <EmptyPanel message={t('market.emptyTokens')} />
      ) : (
        <View style={styles.listStack}>
          {items.slice(0, 30).map((item) => (
            <MarketTokenCard
              key={item.key}
              item={item}
              onQuickBuy={openQuickBuy}
              onOpenChart={handleOpenChart}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, gap: 11 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pageTitle: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  enginePill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1 },
  pulseDot: { width: 6, height: 6, borderRadius: 999 },
  engineText: { fontSize: 10.5, fontWeight: '700' },
  latencyChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1 },
  latencyText: { fontSize: 10.5, fontWeight: '600' },
  toolbarRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  windowGroup: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, height: 34, borderWidth: 1, flexShrink: 0 },
  windowChip: { paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1 },
  windowText: { fontSize: 10.5, fontWeight: '700' },
  searchBar: { flex: 1, minWidth: 0, height: 34, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9 },
  searchInput: { flex: 1, minWidth: 0, width: 0, fontSize: 12, paddingVertical: 2 },
  clearText: { fontSize: 10.5, fontWeight: '700' },
  pillRailScroll: { maxWidth: '100%', flexGrow: 0, flexShrink: 0 },
  pillRail: { gap: 5, paddingVertical: 2, paddingRight: 4, alignItems: 'center', flexGrow: 0 },
  modePill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 3.5, paddingHorizontal: 8, paddingVertical: 5.5, borderWidth: 1, flexShrink: 0 },
  modePillText: { fontSize: 10.5, fontWeight: '600' },
  stageRow: { flexDirection: 'row', gap: 6 },
  stageBtn: { flex: 1, paddingVertical: 6, alignItems: 'center', borderWidth: 1 },
  stageBtnText: { fontSize: 10, fontWeight: '700' },
  sourceWarn: { padding: 8, borderWidth: 1 },
  sourceWarnText: { fontSize: 11 },
  listStack: { gap: 10 },
});
