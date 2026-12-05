import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ActiveWatchChain } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { useWalletUiStore } from '@/features/wallet';
import { useAppTheme } from '@/theme/useAppTheme';
import { useWatchRadarQuery } from '../hooks/useWatchData';
import {
  formatLiveTradeToast,
  useWatchStream,
  type WatchStreamStatus,
} from '../hooks/useWatchStream';
import { WatchRadarCard } from './WatchRadarCard';
import {
  WatchRadarControls,
  type RadarMinWallets,
  type RadarWindowMinutes,
} from './WatchRadarControls';
import { watchRadarStyles as styles } from './watchRadarStyles';

export function WatchRadarView() {
  const activeChain = useWalletUiStore((state) => state.activeChain);
  return <WatchRadarContent key={activeChain} chain={activeChain} />;
}

function WatchRadarContent({ chain }: { chain: ActiveWatchChain }) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const showToast = useWalletUiStore((state) => state.showToast);

  const [windowMinutes, setWindowMinutes] = useState<RadarWindowMinutes>(60);
  const [minWallets, setMinWallets] = useState<RadarMinWallets>(2);
  const [paused, setPaused] = useState(false);
  const [streamStatus, setStreamStatus] = useState<WatchStreamStatus>('connecting');
  const [livePushCount, setLivePushCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastPushAt, setLastPushAt] = useState<string | null>(null);
  const [sessionOpenedAtMs] = useState(() => Date.now());

  const radarQuery = useWatchRadarQuery(chain, windowMinutes, minWallets);
  const trackedWalletCount = radarQuery.data?.trackedWalletCount ?? 0;
  const signals = radarQuery.data?.items ?? [];

  useWatchStream({
    chain,
    enabled: trackedWalletCount >= 2,
    paused,
    onStatusChange: (next) => setStreamStatus(next),
    onTrade: (update) => {
      if (update.latestTrade?.direction !== 'BUY') return;
      const count = Math.max(1, update.tradeCount || 1);
      setLivePushCount((prev) => prev + count);
      setLastPushAt(update.emittedAt);
      if (paused) {
        setPendingCount((prev) => prev + count);
        return;
      }
      const message = formatLiveTradeToast(chain, update, t);
      if (message) showToast(message);
    },
  });

  const effectiveStatus: WatchStreamStatus = paused ? 'paused' : streamStatus;

  const handleResumeAndSync = () => {
    setPaused(false);
    setPendingCount(0);
    void radarQuery.refetch();
  };

  if (radarQuery.isPending && !radarQuery.data) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="watch-radar-loading" />
      </View>
    );
  }

  return (
    <View testID="watch-radar-view" style={styles.container}>
      <WatchRadarControls
        chain={chain}
        trackedWalletCount={trackedWalletCount}
        signalCount={signals.length}
        livePushCount={livePushCount}
        pendingCount={pendingCount}
        lastPushAt={lastPushAt}
        paused={paused}
        effectiveStatus={effectiveStatus}
        windowMinutes={windowMinutes}
        minWallets={minWallets}
        onTogglePause={() => (paused ? handleResumeAndSync() : setPaused(true))}
        onRefresh={() => {
          setPendingCount(0);
          void radarQuery.refetch();
        }}
        onResumeAndSync={handleResumeAndSync}
        onChangeWindow={setWindowMinutes}
        onChangeMinWallets={setMinWallets}
      />

      <Pressable
        testID="watch-radar-open-paper-btn"
        accessibilityRole="button"
        onPress={() => router.push('/paper')}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderWidth: 1,
          borderColor: colors.hairlinePrimary,
          backgroundColor: colors.surfaceLow,
          borderRadius: radius.md,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
          <MaterialSymbol name="auto_mode" size={15} color={colors.primary} />
          <Text
            numberOfLines={1}
            style={{ fontSize: 11.5, fontWeight: '700', color: colors.foreground, flexShrink: 1 }}
          >
            自动纸面交易 · 扫链+雷达策略与盈亏统计
          </Text>
        </View>
        <Text
          numberOfLines={1}
          style={{ fontSize: 11, fontWeight: '700', color: colors.primary, flexShrink: 0 }}
        >
          进入 ›
        </Text>
      </Pressable>

      {radarQuery.isError ? (
        <ErrorPanel error={radarQuery.error} onRetry={() => void radarQuery.refetch()} />
      ) : trackedWalletCount === 0 ? (
        <View
          testID="watch-radar-no-wallets"
          style={[
            styles.emptyCard,
            { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg },
          ]}
        >
          <MaterialSymbol name="radar" size={28} color={colors.primary} />
          <Text style={[styles.emptyTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('watch.radar.empty.noWalletsTitle')}
          </Text>
          <Text style={[styles.emptyBody, { color: colors.mutedForeground }]}>
            {t('watch.radar.empty.noWalletsBody')}
          </Text>
          <Pressable
            testID="watch-radar-add-wallet-cta"
            accessibilityRole="button"
            onPress={() => router.push('/watch')}
            style={[styles.emptyCta, { backgroundColor: colors.primary, borderRadius: radius.pill }]}
          >
            <MaterialSymbol name="add" size={15} color={colors.primaryForeground} />
            <Text style={[styles.emptyCtaText, { color: colors.primaryForeground }]}>
              {t('watch.radar.empty.addWalletCta')}
            </Text>
          </Pressable>
        </View>
      ) : trackedWalletCount < 2 ? (
        <View
          testID="watch-radar-need-more-wallets"
          style={[
            styles.emptyCard,
            { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg },
          ]}
        >
          <MaterialSymbol name="radar" size={26} color={colors.amber} />
          <Text style={[styles.emptyTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('watch.radar.empty.needMoreWalletsTitle')}
          </Text>
          <Text style={[styles.emptyBody, { color: colors.mutedForeground }]}>
            {t('watch.radar.empty.needMoreWalletsBody')}
          </Text>
          <Pressable
            testID="watch-radar-add-wallet-cta"
            accessibilityRole="button"
            onPress={() => router.push('/watch')}
            style={[styles.emptyCta, { backgroundColor: colors.primary, borderRadius: radius.pill }]}
          >
            <MaterialSymbol name="add" size={15} color={colors.primaryForeground} />
            <Text style={[styles.emptyCtaText, { color: colors.primaryForeground }]}>
              {t('watch.radar.empty.addWalletCta')}
            </Text>
          </Pressable>
        </View>
      ) : signals.length === 0 ? (
        <View
          testID="watch-radar-empty"
          style={[
            styles.emptyCard,
            { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg },
          ]}
        >
          <MaterialSymbol name="radar" size={26} color={colors.secondary} />
          <Text style={[styles.emptyTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('watch.radar.empty.noSignalsTitle', { min: minWallets })}
          </Text>
          <Text style={[styles.emptyBody, { color: colors.mutedForeground }]}>
            {t('watch.radar.empty.noSignalsBody', { min: minWallets })}
          </Text>
        </View>
      ) : (
        <View style={styles.feedList}>
          {signals.map((signal) => {
            const fetchedMs = new Date(signal.latestFetchedAt).getTime();
            const isNew = Number.isFinite(fetchedMs) && fetchedMs > sessionOpenedAtMs;
            return (
              <WatchRadarCard key={signal.id} signal={signal} isNew={isNew} onNotify={showToast} />
            );
          })}
        </View>
      )}
    </View>
  );
}
