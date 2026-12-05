import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { compactUsd } from '@/utils/format';

interface MarketStatsBarProps {
  mode: 'trending' | 'launches' | 'sniper';
  isSuccess: boolean;
  sampleCount: number;
  gainersCount: number;
  measuredChangeCount: number;
  maxVol: number | null;
  healthyLaunchSources: number;
  totalLaunchSources: number;
  armedTargetsCount: number;
}

export function MarketStatsBar({
  mode,
  isSuccess,
  sampleCount,
  gainersCount,
  measuredChangeCount,
  maxVol,
  healthyLaunchSources,
  totalLaunchSources,
  armedTargetsCount,
}: MarketStatsBarProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();

  return (
    <View
      style={[
        styles.statsBoard,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.hairline,
          borderRadius: radius.lg,
          paddingVertical: 10,
          paddingHorizontal: spacing.sm,
        },
        webGlow('0 6px 20px rgba(0, 0, 0, 0.30)'),
      ]}
    >
      <View style={styles.statCol}>
        <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>
          {t('market.stats.sampleCount')}
        </Text>
        <Text style={[styles.statValue, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
          {isSuccess ? String(sampleCount) : '—'}
        </Text>
      </View>

      <View style={[styles.statCol, styles.statDivided, { borderLeftColor: colors.hairline }]}>
        <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>
          {mode === 'launches' ? t('market.stats.launchSources') : t('market.stats.positiveRatio')}
        </Text>
        <View style={styles.statInline}>
          <Text style={[styles.statValue, tabularNumStyle, { color: colors.tertiary, fontFamily: fonts.mono }]}>
            {!isSuccess ? '—' : mode === 'launches' && totalLaunchSources > 0
              ? `${healthyLaunchSources}/${totalLaunchSources}`
              : measuredChangeCount > 0
                ? `${Math.round((gainersCount / measuredChangeCount) * 100)}%`
                : '—'}
          </Text>
          <MaterialSymbol name="trending_up" size={12} color={colors.tertiary} />
        </View>
      </View>

      <View style={[styles.statCol, styles.statDivided, { borderLeftColor: colors.hairline }]}>
        <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>
          {mode === 'sniper' ? t('market.stats.armedTargets') : t('market.stats.topVolume')}
        </Text>
        <Text style={[styles.statValue, tabularNumStyle, { color: colors.primary, fontFamily: fonts.mono }]}>
          {!isSuccess ? '—' : mode === 'sniper'
            ? String(armedTargetsCount)
            : maxVol != null
              ? compactUsd(maxVol)
              : '—'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  statsBoard: { flexDirection: 'row', borderWidth: 1 },
  statCol: { flex: 1, paddingHorizontal: 8, gap: 3 },
  statDivided: { borderLeftWidth: 1 },
  statInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statLabel: { fontSize: 10, fontWeight: '500' },
  statValue: { fontSize: 13.5, fontWeight: '700' },
});
