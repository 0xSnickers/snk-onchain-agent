import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { activityLogStyles as styles } from './activityLogStyles';

interface ActivityMetricsRowProps {
  hasConnectedScope: boolean;
  showRunsSection: boolean;
  showWalletSection: boolean;
  runsReady: boolean;
  txReady: boolean;
  runCount: number;
  txCount: number;
}

export function ActivityMetricsRow({
  hasConnectedScope,
  showRunsSection,
  showWalletSection,
  runsReady,
  txReady,
  runCount,
  txCount,
}: ActivityMetricsRowProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View style={[styles.metricsRow, { backgroundColor: colors.surfaceLow, borderRadius: radius.lg }]}>
      <View style={[styles.metricTile, { backgroundColor: 'rgba(31, 31, 40, 0.72)', borderRadius: radius.md }]}>
        <View style={[styles.metricIconBox, { backgroundColor: 'rgba(183, 109, 255, 0.20)', borderRadius: radius.md }]}>
          <MaterialSymbol name="smart_toy" size={16} color={colors.primary} />
        </View>
        <View style={styles.metricCol}>
          <Text numberOfLines={1} style={[styles.metricLabel, { color: colors.mutedForeground }]}>
            {t('activity.metrics.runCount')}
          </Text>
          <View style={styles.metricValRow}>
            <Text
              testID="activity-metric-runs"
              style={[styles.metricNumber, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.heading }]}
            >
              {hasConnectedScope && showRunsSection && runsReady ? String(runCount) : '—'}
            </Text>
            <Text style={[styles.metricUnit, { color: colors.primary, fontFamily: fonts.mono }]}>RUN</Text>
          </View>
        </View>
      </View>

      <View style={[styles.metricTile, { backgroundColor: 'rgba(31, 31, 40, 0.72)', borderRadius: radius.md }]}>
        <View style={[styles.metricIconBox, { backgroundColor: colors.secondarySoft, borderRadius: radius.md }]}>
          <MaterialSymbol name="receipt_long" size={16} color={colors.secondary} />
        </View>
        <View style={styles.metricCol}>
          <Text numberOfLines={1} style={[styles.metricLabel, { color: colors.mutedForeground }]}>
            {t('activity.metrics.txCount')}
          </Text>
          <View style={styles.metricValRow}>
            <Text
              testID="activity-metric-tx"
              style={[styles.metricNumber, tabularNumStyle, { color: colors.secondary, fontFamily: fonts.heading }]}
            >
              {hasConnectedScope && showWalletSection && txReady ? String(txCount) : '—'}
            </Text>
            <Text style={[styles.metricUnit, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>TX</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
