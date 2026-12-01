import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { LoadingPanel } from '@/components/ui/StateBanner';
import { useAgentConfigQuery } from '@/features/wallet';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { useSniperBoardQuery } from '../hooks/useSniperData';
import { AppearancePreferencesCard } from './AppearancePreferencesCard';
import { GuardSafeguardConsole } from './GuardSafeguardConsole';

export interface SettingsGuardViewProps {
  embedded?: boolean;
  onNavigateAway?: () => void;
}

export function SettingsGuardView({ embedded = false, onNavigateAway }: SettingsGuardViewProps = {}) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const boardQuery = useSniperBoardQuery();
  const configQuery = useAgentConfigQuery();

  const controls = boardQuery.data?.controls;
  const executionEnabled = configQuery.data?.executionEnabled;
  const rpcConfigured = configQuery.data?.rpcConfigured;

  if (boardQuery.isPending && !boardQuery.data) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="settings-page-loading" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {!embedded ? (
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
                webGlow('0 0 14px rgba(221, 183, 255, 0.24)'),
              ]}
            >
              <MaterialSymbol name="security" size={19} color={colors.primary} filled />
            </View>
            <View style={styles.titleCol}>
              <View style={styles.titleLine}>
                <Text
                  numberOfLines={1}
                  style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}
                >
                  {t('guardPage.title')}
                </Text>
                <View style={[styles.badge, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}>
                  <Text style={[styles.badgeText, { color: colors.primary, fontFamily: fonts.mono }]}>
                    {t('guardPage.badge')}
                  </Text>
                </View>
              </View>
              <Text
                numberOfLines={1}
                style={[styles.subtitle, { color: colors.outline, fontFamily: fonts.mono }]}
              >
                {t('guardPage.subtitle')}
              </Text>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onNavigateAway?.();
              router.push('/radar');
            }}
            style={[
              styles.radarChip,
              {
                backgroundColor: colors.surfaceHigh,
                borderColor: colors.hairline,
                borderRadius: radius.md,
              },
            ]}
          >
            <MaterialSymbol name="radar" size={14} color={colors.secondary} />
            <Text style={[styles.radarChipText, { color: colors.secondary }]}>
              {t('guardPage.openRadar')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* 3-Col Guard Baseline Strip (real /sniper/board + /agent/config data only) */}
      <View
        style={[
          styles.statGrid,
          {
            backgroundColor: colors.surfaceLow,
            borderColor: colors.hairline,
            borderRadius: radius.lg,
            padding: spacing.md,
          },
          webGlow('0 4px 20px rgba(0, 0, 0, 0.36)'),
        ]}
      >
        <View style={styles.statItem}>
          <View style={styles.statHead}>
            <MaterialSymbol name="shield" size={13} color={colors.outline} />
            <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>
              {t('guardPage.stats.gate')}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.statVal,
              {
                color: controls?.armed ? colors.primary : colors.mutedForeground,
                fontFamily: fonts.mono,
              },
            ]}
          >
            {boardQuery.isSuccess
              ? controls?.armed
                ? t('guardPage.stats.armed')
                : t('guardPage.stats.disarmed')
              : '—'}
          </Text>
        </View>

        <View style={styles.statItem}>
          <View style={styles.statHead}>
            <MaterialSymbol name="tune" size={13} color={colors.outline} />
            <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>
              {t('guardPage.stats.caps')}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.statVal,
              tabularNumStyle,
              { color: colors.secondary, fontFamily: fonts.mono },
            ]}
          >
            {boardQuery.isSuccess && controls
              ? `$${controls.maxUsd}/$${controls.dailyUsdCap}`
              : '—'}
          </Text>
        </View>

        <View style={styles.statItem}>
          <View style={styles.statHead}>
            <MaterialSymbol name="lock" size={13} color={colors.outline} />
            <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>
              {t('guardPage.stats.boundary')}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.statVal,
              {
                color: executionEnabled ? colors.tertiary : colors.emerald,
                fontFamily: fonts.mono,
              },
            ]}
          >
            {configQuery.isSuccess
              ? executionEnabled
                ? t('guardPage.stats.execOn')
                : t('guardPage.stats.safeOff')
              : '—'}
          </Text>
          {configQuery.isSuccess ? (
            <Text
              numberOfLines={1}
              style={[styles.statMeta, { color: colors.outline, fontFamily: fonts.mono }]}
            >
              {rpcConfigured ? 'RPC READY' : 'RPC UNSET'}
            </Text>
          ) : null}
        </View>
      </View>

      {/* Primary Safeguard Form (/sniper/controls) */}
      <GuardSafeguardConsole />

      {/* Local Appearance & Locale Persistence */}
      <AppearancePreferencesCard />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, gap: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  iconBox: {
    width: 34,
    height: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleCol: { flex: 1, minWidth: 0, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 19, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1 },
  badge: { paddingHorizontal: 6, paddingVertical: 2, flexShrink: 0 },
  badgeText: { fontSize: 9.5, fontWeight: '700' },
  subtitle: { fontSize: 10.5 },
  radarChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderWidth: 1,
    flexShrink: 0,
  },
  radarChipText: { fontSize: 11, fontWeight: '600' },
  statGrid: { flexDirection: 'row', gap: 8, borderWidth: 1 },
  statItem: { flex: 1, minWidth: 0, gap: 4 },
  statHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statLabel: { fontSize: 10.5, fontWeight: '600', flexShrink: 1 },
  statVal: { fontSize: 14.5, fontWeight: '700' },
  statMeta: { fontSize: 9.5, fontWeight: '600' },
});
