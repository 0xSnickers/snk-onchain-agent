import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useQuickBuyLauncher } from '@/features/market';
import { useWalletUiStore } from '@/features/wallet';
import { webGlass, webGlow, webGradient } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { VaultHeader } from './VaultHeader';
import { vaultShellStyles as styles } from './vaultShellStyles';

export type VaultTabKey = 'wallet' | 'market' | 'scanner' | 'radar';

export interface VaultNavState {
  activeTab: VaultTabKey | undefined;
  isSubPage: boolean;
}

interface TabItem {
  key: VaultTabKey;
  icon: string;
  href: '/' | '/market' | '/scanner' | '/radar';
}

const LEFT_TABS: TabItem[] = [
  { key: 'wallet', icon: 'account_balance_wallet', href: '/' },
  { key: 'market', icon: 'local_fire_department', href: '/market' },
];

const RIGHT_TABS: TabItem[] = [
  { key: 'scanner', icon: 'auto_mode', href: '/scanner' },
  { key: 'radar', icon: 'radar', href: '/radar' },
];

export function resolveVaultNavState(pathname: string, explicitTab?: VaultTabKey): VaultNavState {
  if (pathname === '/') return { activeTab: explicitTab ?? 'wallet', isSubPage: false };
  if (pathname === '/market' || pathname === '/market/') {
    return { activeTab: explicitTab ?? 'market', isSubPage: false };
  }
  if (pathname === '/scanner' || pathname === '/scanner/') {
    return { activeTab: explicitTab ?? 'scanner', isSubPage: false };
  }
  if (
    pathname === '/radar' ||
    pathname === '/radar/' ||
    pathname === '/settings' ||
    pathname === '/settings/'
  ) {
    return { activeTab: explicitTab ?? 'radar', isSubPage: false };
  }
  if (pathname.startsWith('/watch') || pathname.startsWith('/token')) {
    return { activeTab: explicitTab ?? 'market', isSubPage: true };
  }
  if (
    pathname.startsWith('/send') ||
    pathname.startsWith('/receive') ||
    pathname.startsWith('/connect') ||
    pathname.startsWith('/activity')
  ) {
    return { activeTab: explicitTab ?? 'wallet', isSubPage: true };
  }
  if (pathname.startsWith('/market')) return { activeTab: explicitTab ?? 'market', isSubPage: true };
  if (pathname.startsWith('/scanner')) return { activeTab: explicitTab ?? 'scanner', isSubPage: true };
  if (pathname.startsWith('/radar') || pathname.startsWith('/settings')) {
    return { activeTab: explicitTab ?? 'radar', isSubPage: true };
  }
  return { activeTab: explicitTab, isSubPage: Boolean(explicitTab) };
}

export function VaultShell({
  children,
  activeTab,
}: {
  children: ReactNode;
  activeTab?: VaultTabKey;
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const { colors, isDark, radius, spacing } = useAppTheme();
  const toastMessage = useWalletUiStore((state) => state.toastMessage);
  const isQuickBuyOpen = useWalletUiStore((state) => Boolean(state.quickBuyTarget));
  const { openSwapPreview, isOpening } = useQuickBuyLauncher();

  const { activeTab: resolvedTab, isSubPage } = resolveVaultNavState(pathname, activeTab);

  const renderTab = (tab: TabItem) => {
    const active = resolvedTab === tab.key;
    const rootActive = active && !isSubPage;
    const parentSubActive = active && isSubPage;
    return (
      <Pressable
        key={tab.key}
        testID={`vault-tab-${tab.key}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        onPress={() => router.push(tab.href)}
        style={styles.tabItem}
      >
        <MaterialSymbol
          name={tab.icon}
          size={22}
          color={active ? colors.primary : colors.mutedForeground}
          filled={rootActive}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.tabLabel,
            {
              color: active ? colors.primary : colors.mutedForeground,
              fontWeight: active ? '600' : '500',
            },
          ]}
        >
          {t(`shell.tabs.${tab.key}`)}
        </Text>
        {rootActive ? (
          <View
            testID={`vault-tab-active-bar-${tab.key}`}
            style={[
              styles.activeBar,
              { backgroundColor: colors.primary, borderRadius: radius.pill },
              webGlow('0 0 10px #ddb7ff'),
            ]}
          />
        ) : parentSubActive ? (
          <View
            testID={`vault-tab-subpage-dot-${tab.key}`}
            style={[
              styles.subPageDot,
              { backgroundColor: colors.primary, borderRadius: radius.pill },
              webGlow('0 0 8px #ddb7ff'),
            ]}
          />
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={[styles.outerBackdrop, { backgroundColor: colors.surfaceLowest }]}>
      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        style={[
          styles.phoneFrame,
          { backgroundColor: colors.surface, borderColor: colors.hairline },
          webGlow('0 0 60px rgba(0, 0, 0, 0.65)'),
        ]}
      >
        <VaultHeader />

        <ScrollView
          testID="vault-scroll"
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>

        {toastMessage ? (
          <View
            accessibilityLiveRegion="polite"
            style={[
              styles.toast,
              {
                backgroundColor: colors.surfaceBright,
                borderColor: colors.hairlinePrimary,
                borderRadius: radius.pill,
              },
              webGlow('0 8px 28px rgba(0, 0, 0, 0.55)'),
            ]}
          >
            <MaterialSymbol name="check_circle" size={16} color={colors.primary} filled />
            <Text numberOfLines={2} style={[styles.toastText, { color: colors.foreground }]}>
              {toastMessage}
            </Text>
          </View>
        ) : null}

        <View
          testID="vault-bottom-bar"
          style={[
            styles.bottomBar,
            {
              backgroundColor: colors.bottomBarGlass,
              borderTopColor: colors.hairline,
            },
            webGlass(24, '0 -8px 32px rgba(183, 109, 255, 0.14)'),
          ]}
        >
          {LEFT_TABS.map(renderTab)}

          <Pressable
            testID="vault-fab-swap"
            accessibilityRole="button"
            accessibilityLabel={t('shell.tabs.swap')}
            accessibilityState={{ busy: isOpening, selected: isQuickBuyOpen }}
            disabled={isOpening}
            onPress={() => void openSwapPreview()}
            style={styles.fabSlot}
          >
            <View
              style={[
                styles.fabCircle,
                {
                  backgroundColor: colors.primaryContainer,
                  borderColor: colors.surface,
                  borderRadius: radius.pill,
                },
                webGradient(
                  isDark
                    ? 'linear-gradient(135deg, #ddb7ff 0%, #b76dff 52%, #5c4de1 100%)'
                    : 'linear-gradient(135deg, #9333ea 0%, #7c2ae8 55%, #4f46e5 100%)',
                ),
                webGlow(
                  isQuickBuyOpen
                    ? '0 0 22px rgba(221, 183, 255, 0.58)'
                    : '0 0 18px rgba(183, 109, 255, 0.42)',
                ),
              ]}
            >
              <MaterialSymbol name="swap_horiz" size={23} color={colors.primaryForeground} />
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.fabLabel,
                {
                  color: isQuickBuyOpen ? colors.primary : colors.mutedForeground,
                  fontWeight: isQuickBuyOpen ? '600' : '500',
                },
              ]}
            >
              {t('shell.tabs.swap')}
            </Text>
          </Pressable>

          {RIGHT_TABS.map(renderTab)}
        </View>
      </SafeAreaView>
    </View>
  );
}
