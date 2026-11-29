import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ActiveWatchChain } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import type { WatchStreamStatus } from '../hooks/useWatchStream';
import {
  WatchRadarFilters,
  type RadarMinWallets,
  type RadarWindowMinutes,
} from './WatchRadarFilters';
import { watchRadarStyles as styles } from './watchRadarStyles';

export type { RadarMinWallets, RadarWindowMinutes };

function formatClock(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export interface WatchRadarControlsProps {
  chain: ActiveWatchChain;
  trackedWalletCount: number;
  signalCount: number;
  livePushCount: number;
  pendingCount: number;
  lastPushAt: string | null;
  paused: boolean;
  effectiveStatus: WatchStreamStatus;
  windowMinutes: RadarWindowMinutes;
  minWallets: RadarMinWallets;
  onTogglePause: () => void;
  onRefresh: () => void;
  onResumeAndSync: () => void;
  onChangeWindow: (value: RadarWindowMinutes) => void;
  onChangeMinWallets: (value: RadarMinWallets) => void;
}

export function WatchRadarControls({
  chain,
  trackedWalletCount,
  signalCount,
  livePushCount,
  pendingCount,
  lastPushAt,
  paused,
  effectiveStatus,
  windowMinutes,
  minWallets,
  onTogglePause,
  onRefresh,
  onResumeAndSync,
  onChangeWindow,
  onChangeMinWallets,
}: WatchRadarControlsProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();

  const statusTone =
    effectiveStatus === 'live'
      ? { fg: colors.emerald, bg: colors.emeraldContainer, border: 'rgba(52, 211, 153, 0.35)' }
      : effectiveStatus === 'paused'
        ? { fg: colors.mutedForeground, bg: colors.surfaceHigh, border: colors.hairline }
        : { fg: colors.amber, bg: colors.amberContainer, border: 'rgba(246, 190, 22, 0.35)' };

  return (
    <>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: colors.primarySoft,
                borderColor: colors.hairlinePrimary,
                borderRadius: radius.md,
              },
              webGlow('0 0 14px rgba(221, 183, 255, 0.26)'),
            ]}
          >
            <MaterialSymbol name="radar" size={19} color={colors.primary} filled />
          </View>
          <View style={styles.titleCol}>
            <View style={styles.titleLine}>
              <Text
                numberOfLines={1}
                style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}
              >
                {t('watch.radar.title')}
              </Text>
              <View
                testID="watch-radar-live-pill"
                style={[
                  styles.livePill,
                  {
                    backgroundColor: statusTone.bg,
                    borderColor: statusTone.border,
                    borderRadius: radius.pill,
                  },
                ]}
              >
                <View style={[styles.liveDot, { backgroundColor: statusTone.fg }]} />
                <Text style={[styles.livePillText, { color: statusTone.fg, fontFamily: fonts.mono }]}>
                  {t(`watch.radar.status.${effectiveStatus}`)}
                </Text>
              </View>
            </View>
            <Text
              numberOfLines={1}
              style={[styles.subtitle, { color: colors.outline, fontFamily: fonts.mono }]}
            >
              {t('watch.radar.subtitle', { min: minWallets })}
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            testID="watch-radar-pause-btn"
            accessibilityRole="button"
            accessibilityLabel={paused ? t('watch.radar.resume') : t('watch.radar.pause')}
            onPress={onTogglePause}
            style={[
              styles.iconBtn,
              {
                backgroundColor: paused ? colors.primarySoft : colors.surfaceHigh,
                borderColor: paused ? colors.hairlinePrimary : colors.hairline,
                borderRadius: radius.md,
              },
            ]}
          >
            {paused ? (
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary, marginLeft: 1 }}>
                ▶
              </Text>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2.5 }}>
                <View
                  style={{
                    width: 2.5,
                    height: 10,
                    borderRadius: 1,
                    backgroundColor: colors.mutedForeground,
                  }}
                />
                <View
                  style={{
                    width: 2.5,
                    height: 10,
                    borderRadius: 1,
                    backgroundColor: colors.mutedForeground,
                  }}
                />
              </View>
            )}
          </Pressable>

          <Pressable
            testID="watch-radar-refresh-btn"
            accessibilityRole="button"
            accessibilityLabel={t('watch.activity.refresh')}
            onPress={onRefresh}
            style={[
              styles.iconBtn,
              { backgroundColor: colors.surfaceHigh, borderColor: colors.hairline, borderRadius: radius.md },
            ]}
          >
            <MaterialSymbol name="sync" size={16} color={colors.mutedForeground} />
          </Pressable>

          <Pressable
            testID="watch-radar-manage-btn"
            accessibilityRole="button"
            onPress={() => router.push('/watch')}
            style={[
              styles.manageChip,
              { backgroundColor: colors.surfaceHigh, borderColor: colors.hairline, borderRadius: radius.md },
            ]}
          >
            <MaterialSymbol name="visibility" size={13} color={colors.primary} />
            <Text style={[styles.manageChipText, { color: colors.foreground }]}>
              {t('watch.radar.manageWallets')}
            </Text>
          </Pressable>
        </View>
      </View>

      <View
        style={[
          styles.statGrid,
          {
            backgroundColor: colors.surfaceLow,
            borderColor: colors.hairline,
            borderRadius: radius.lg,
            padding: spacing.md,
          },
          webGlow('0 4px 20px rgba(0, 0, 0, 0.34)'),
        ]}
      >
        <View style={styles.statItem}>
          <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>
            {t('watch.radar.stats.tracked')}
          </Text>
          <Text
            testID="watch-radar-tracked-count"
            style={[styles.statVal, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}
          >
            {trackedWalletCount}
          </Text>
          <Text numberOfLines={1} style={[styles.statSub, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
            {chain.toUpperCase()}
          </Text>
        </View>

        <View style={styles.statItem}>
          <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>
            {t('watch.radar.stats.signals')}
          </Text>
          <Text
            testID="watch-radar-signal-count"
            style={[styles.statVal, tabularNumStyle, { color: colors.emerald, fontFamily: fonts.mono }]}
          >
            {signalCount}
          </Text>
          <Text numberOfLines={1} style={[styles.statSub, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
            {t('watch.radar.stats.minRule', { min: minWallets })}
          </Text>
        </View>

        <View style={styles.statItem}>
          <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>
            {t('watch.radar.stats.stream')}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.statVal,
              tabularNumStyle,
              { color: livePushCount > 0 ? colors.primary : colors.secondary, fontFamily: fonts.mono },
            ]}
          >
            {livePushCount > 0
              ? t('watch.radar.stats.pushedCount', { count: livePushCount })
              : t('watch.radar.stats.idle')}
          </Text>
          <Text numberOfLines={1} style={[styles.statSub, { color: colors.outline, fontFamily: fonts.mono }]}>
            {lastPushAt ? formatClock(lastPushAt) : 'SSE'}
          </Text>
        </View>
      </View>

      {paused && pendingCount > 0 ? (
        <Pressable
          testID="watch-radar-pending-banner"
          accessibilityRole="button"
          onPress={onResumeAndSync}
          style={[
            styles.pendingBanner,
            { backgroundColor: colors.primarySoft, borderColor: colors.hairlinePrimary, borderRadius: radius.md },
          ]}
        >
          <View style={styles.pendingLeft}>
            <MaterialSymbol name="notifications" size={15} color={colors.primary} />
            <Text style={[styles.pendingText, { color: colors.primary }]}>
              {t('watch.radar.pendingBanner', { count: pendingCount })}
            </Text>
          </View>
          <MaterialSymbol name="sync" size={15} color={colors.primary} />
        </Pressable>
      ) : null}

      <WatchRadarFilters
        windowMinutes={windowMinutes}
        minWallets={minWallets}
        onChangeWindow={onChangeWindow}
        onChangeMinWallets={onChangeMinWallets}
      />
    </>
  );
}
