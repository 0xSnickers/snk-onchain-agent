import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { locales } from '@/core/i18n/locales';
import { colorModes, themeNames } from '@/core/theme/theme';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';

export function AppearancePreferencesCard() {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const locale = usePreferencesStore((state) => state.locale);
  const setLocale = usePreferencesStore((state) => state.setLocale);
  const themeName = usePreferencesStore((state) => state.theme);
  const setTheme = usePreferencesStore((state) => state.setTheme);
  const colorMode = usePreferencesStore((state) => state.colorMode);
  const setColorMode = usePreferencesStore((state) => state.setColorMode);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.hairline,
          borderRadius: radius.lg,
          padding: spacing.lg,
        },
        webGlow('0 6px 24px rgba(0, 0, 0, 0.32)'),
      ]}
    >
      <View style={styles.headRow}>
        <View style={[styles.iconBox, { backgroundColor: colors.secondarySoft, borderRadius: radius.md }]}>
          <MaterialSymbol name="tune" size={16} color={colors.secondary} />
        </View>
        <View style={styles.headTextCol}>
          <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('settings.theme')} · {t('settings.language')}
          </Text>
          <Text style={[styles.subtitle, { color: colors.outline, fontFamily: fonts.mono }]}>
            {t('guardPage.appearanceSubtitle')}
          </Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionLabel, { color: colors.outline }]}>{t('settings.theme')}</Text>
        <View style={styles.prefRow}>
          {themeNames.map((name) => {
            const active = themeName === name;
            return (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setTheme(name)}
                style={[
                  styles.chip,
                  {
                    borderRadius: radius.pill,
                    backgroundColor: active ? colors.primary : colors.surfaceContainer,
                  },
                  active ? webGlow('0 0 12px rgba(221, 183, 255, 0.30)') : null,
                ]}
              >
                <Text style={[styles.chipText, { color: active ? colors.primaryForeground : colors.mutedForeground }]}>
                  {t(`settings.themeNames.${name}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionLabel, { color: colors.outline }]}>{t('settings.colorMode')}</Text>
        <View style={styles.prefRow}>
          {colorModes.map((mode) => {
            const active = colorMode === mode;
            return (
              <Pressable
                key={mode}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setColorMode(mode)}
                style={[
                  styles.chip,
                  {
                    borderRadius: radius.pill,
                    backgroundColor: active ? colors.secondary : colors.surfaceContainer,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? colors.secondaryForeground : colors.mutedForeground }]}>
                  {t(`settings.colorModeNames.${mode}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionLabel, { color: colors.outline }]}>{t('settings.language')}</Text>
        <View style={styles.prefRow}>
          {locales.map((loc) => {
            const active = locale === loc;
            return (
              <Pressable
                key={loc}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setLocale(loc)}
                style={[
                  styles.chip,
                  {
                    borderRadius: radius.pill,
                    backgroundColor: active ? colors.tertiary : colors.surfaceContainer,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? colors.onTertiary : colors.mutedForeground }]}>
                  {loc === 'zh-CN' ? '简体中文' : 'English'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, gap: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  headTextCol: { flex: 1, minWidth: 0, gap: 2 },
  iconBox: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  title: { fontSize: 15, fontWeight: '700' },
  subtitle: { fontSize: 10 },
  section: { gap: 6 },
  sectionLabel: { fontSize: 10.5, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  prefRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 13, paddingVertical: 6 },
  chipText: { fontSize: 11.5, fontWeight: '600' },
});
