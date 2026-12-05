import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { SniperControls } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useWalletUiStore } from '@/features/wallet';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { radarConsoleViewStyles as styles } from './radarConsoleViewStyles';

export interface NavigationRouteLike {
  name?: string;
  path?: string;
}

export interface NavigationStateLike {
  index?: number;
  routes?: readonly NavigationRouteLike[];
}

export function isOnchainRoute(route?: NavigationRouteLike | null): boolean {
  if (!route) return false;
  const name = route.name ?? '';
  const path = route.path ?? '';
  return (
    name === 'market' ||
    name.startsWith('market/') ||
    path === '/market' ||
    path.startsWith('/market/') ||
    path.startsWith('/market?')
  );
}

export function canGoBackToOnchainRoute(state?: NavigationStateLike | null): boolean {
  if (!state || typeof state.index !== 'number' || state.index <= 0 || !Array.isArray(state.routes)) {
    return false;
  }
  return isOnchainRoute(state.routes[state.index - 1]);
}

export function RadarSubpageContextBar() {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const openSettingsSheet = useWalletUiStore((state) => state.openSettingsSheet);

  return (
    <View
      style={[
        styles.contextStrip,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.hairline,
          borderRadius: radius.md,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/market')}
        style={styles.crumbLink}
      >
        <MaterialSymbol name="local_fire_department" size={13} color={colors.primary} />
        <Text style={[styles.crumbParent, { color: colors.primary }]}>
          {t('radar.parentCrumb')}
        </Text>
        <MaterialSymbol name="chevron_right" size={13} color={colors.outline} />
        <Text style={[styles.crumbCurrent, { color: colors.foreground, fontFamily: fonts.mono }]}>
          {t('radar.subpageTag')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={openSettingsSheet}
        style={styles.contextAction}
      >
        <MaterialSymbol name="security" size={12} color={colors.mutedForeground} />
        <Text style={[styles.contextActionText, { color: colors.mutedForeground }]}>
          {t('shell.tabs.settings')}
        </Text>
      </Pressable>
    </View>
  );
}

export function RadarGuardSummaryBar({
  isSuccess,
  controls,
}: {
  isSuccess: boolean;
  controls: SniperControls | undefined;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const openSettingsSheet = useWalletUiStore((state) => state.openSettingsSheet);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={openSettingsSheet}
      style={[
        styles.guardLinkCard,
        {
          backgroundColor: colors.surfaceHigh,
          borderColor: colors.hairlinePrimary,
          borderRadius: radius.lg,
        },
        webGlow('0 6px 24px rgba(0, 0, 0, 0.36)'),
      ]}
    >
      <View style={styles.guardLinkLeft}>
        <View style={[styles.guardIconWrap, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
          <MaterialSymbol name="shield" size={16} color={colors.primary} />
        </View>
        <View style={styles.flexCol}>
          <Text style={[styles.guardLinkTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('radar.guardLinkTitle')}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.guardLinkMeta, tabularNumStyle, { color: colors.outline, fontFamily: fonts.mono }]}
          >
            {isSuccess && controls
              ? `${controls.armed ? t('radar.guardStatusArmed') : t('radar.guardStatusDisarmed')} · $${controls.maxUsd} / $${controls.dailyUsdCap} USDT`
              : '—'}
          </Text>
        </View>
      </View>
      <View style={[styles.guardLinkBtn, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
        <Text style={[styles.guardLinkBtnText, { color: colors.primary }]}>
          {t('radar.guardLinkAction')}
        </Text>
        <MaterialSymbol name="chevron_right" size={15} color={colors.primary} />
      </View>
    </Pressable>
  );
}
