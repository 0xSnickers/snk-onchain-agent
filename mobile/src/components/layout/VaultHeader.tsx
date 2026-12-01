import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useHealthQuery, useWalletUiStore } from '@/features/wallet';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { webGlass, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { ChainDropdown, formatChainLabel } from './ChainDropdown';

/**
 * 顶部导航栏：
 * - 所有页面统一使用单链下拉 ChainDropdown（绿点 + 当前链名 Solana/BSC + 向下箭头）
 * - /market、/radar、/watch、/settings 右侧保留参数设置入口
 * - 其余页面右侧保留语言切换（EN / 中）与连接/会话头像入口
 */
export function VaultHeader() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const activeChain = useWalletUiStore((state) => state.activeChain);
  const settingsSheetOpen = useWalletUiStore((state) => state.settingsSheetOpen);
  const openSettingsSheet = useWalletUiStore((state) => state.openSettingsSheet);
  const locale = usePreferencesStore((state) => state.locale);
  const setLocale = usePreferencesStore((state) => state.setLocale);
  const healthQuery = useHealthQuery();
  const apiOnline = healthQuery.data?.status === 'ok';
  const isProFeed =
    pathname.startsWith('/market') ||
    pathname.startsWith('/radar') ||
    pathname.startsWith('/watch') ||
    pathname.startsWith('/token') ||
    pathname.startsWith('/settings');

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: colors.surfaceGlass,
          borderBottomColor: colors.hairline,
          paddingHorizontal: spacing.md,
        },
        webGlass(20, '0 4px 24px rgba(0, 0, 0, 0.48)'),
      ]}
    >
      <Pressable accessibilityRole="button" onPress={() => router.push('/')} style={styles.brandGroup}>
        <View
          style={[
            styles.brandIconWrap,
            {
              backgroundColor: 'rgba(183, 109, 255, 0.18)',
              borderColor: 'rgba(221, 183, 255, 0.34)',
              borderRadius: radius.md,
            },
            webGlow('0 0 12px rgba(221, 183, 255, 0.28)'),
          ]}
        >
          <MaterialSymbol name="bolt" size={18} color={colors.primary} filled />
        </View>
        <View style={styles.brandTextCol}>
          <View testID="vault-header-brand-title-row" style={styles.brandTitleRow}>
            <Text
              testID="vault-header-brand-title"
              numberOfLines={1}
              style={[styles.brandTitle, { color: colors.foreground, fontFamily: fonts.heading }]}
            >
              {t('shell.brandTitle')}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.brandSub,
              {
                color: isProFeed ? colors.outline : colors.primary,
                fontFamily: isProFeed ? fonts.mono : fonts.body,
              },
            ]}
          >
            {isProFeed
              ? `${formatChainLabel(activeChain)} · ${apiOnline ? t('shell.onlineBadge') : t('shell.offlineBadge')}`
              : t('shell.brandSubtitle')}
          </Text>
        </View>
      </Pressable>

      <View style={styles.headerControls}>
        <ChainDropdown resetKey={pathname} />

        {isProFeed ? (
          <Pressable
            testID="vault-header-settings-btn"
            accessibilityRole="button"
            accessibilityLabel={t('shell.tabs.settings')}
            accessibilityState={{ selected: settingsSheetOpen }}
            onPress={openSettingsSheet}
            style={[
              styles.iconCircle,
              {
                backgroundColor: settingsSheetOpen ? colors.primarySoft : colors.surfaceHigh,
                borderColor: settingsSheetOpen ? colors.hairlinePrimary : colors.hairline,
                borderRadius: radius.pill,
              },
              settingsSheetOpen ? webGlow('0 0 12px rgba(221, 183, 255, 0.28)') : null,
            ]}
          >
            <MaterialSymbol
              name="tune"
              size={16}
              color={settingsSheetOpen ? colors.primary : colors.mutedForeground}
            />
          </Pressable>
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('settings.language')}
              onPress={() => setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN')}
              style={[styles.bellBtn, { borderRadius: radius.pill }]}
            >
              <Text style={[styles.langText, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                {locale === 'zh-CN' ? 'EN' : '中'}
              </Text>
              <View
                style={[
                  styles.notifDot,
                  { backgroundColor: colors.primaryContainer, borderColor: colors.surface },
                ]}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('connect.title')}
              onPress={() => router.push('/connect')}
              style={[
                styles.avatarCircle,
                { backgroundColor: colors.primary, borderRadius: radius.pill },
                webGlow('0 0 12px rgba(221, 183, 255, 0.40)'),
              ]}
            >
              <MaterialSymbol name="person" size={16} color={colors.primaryForeground} />
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    gap: 6,
    zIndex: 20,
  },
  brandGroup: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1, minWidth: 0 },
  brandIconWrap: {
    width: 30,
    height: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  brandTextCol: { flexShrink: 1, minWidth: 0, gap: 1 },
  brandTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  brandTitle: { fontSize: 12.5, fontWeight: '700', letterSpacing: 0.1 },
  brandSub: { fontSize: 9, fontWeight: '600', letterSpacing: 0.45 },
  headerControls: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  iconCircle: { width: 32, height: 32, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  bellBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notifDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  langText: { fontSize: 11, fontWeight: '700' },
  avatarCircle: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
});
