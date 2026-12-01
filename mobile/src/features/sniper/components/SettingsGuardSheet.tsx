import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useWalletUiStore } from '@/features/wallet';
import { webGlass, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { SettingsGuardView } from './SettingsGuardView';

export function SettingsGuardSheet() {
  const open = useWalletUiStore((state) => state.settingsSheetOpen);
  const close = useWalletUiStore((state) => state.closeSettingsSheet);
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();

  if (!open) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }, webGlass(12)]}>
        <Pressable
          testID="settings-sheet-backdrop"
          accessibilityRole="button"
          accessibilityLabel={t('watch.form.close')}
          onPress={close}
          style={styles.backdropDismiss}
        />

        <View
          testID="settings-guard-sheet"
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surfaceLow,
              borderColor: colors.hairlinePrimary,
              borderTopLeftRadius: radius.xxl,
              borderTopRightRadius: radius.xxl,
            },
            webGlow('0 -10px 40px rgba(0, 0, 0, 0.60)'),
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: colors.outlineVariant }]} />
          </View>

          <View
            style={[
              styles.headerRow,
              {
                borderBottomColor: colors.hairline,
                paddingHorizontal: spacing.lg,
              },
            ]}
          >
            <View style={styles.headerTitleGroup}>
              <View
                style={[
                  styles.iconBadge,
                  {
                    backgroundColor: colors.primarySoft,
                    borderColor: colors.hairlinePrimary,
                    borderRadius: radius.sm,
                  },
                ]}
              >
                <MaterialSymbol name="security" size={16} color={colors.primary} filled />
              </View>
              <View style={styles.titleCol}>
                <View style={styles.titleLine}>
                  <Text
                    testID="settings-sheet-title"
                    numberOfLines={1}
                    style={[styles.sheetTitle, { color: colors.foreground, fontFamily: fonts.heading }]}
                  >
                    {t('guardPage.title')}
                  </Text>
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: colors.primarySoft, borderRadius: radius.sm },
                    ]}
                  >
                    <Text style={[styles.badgeText, { color: colors.primary, fontFamily: fonts.mono }]}>
                      {t('guardPage.badge')}
                    </Text>
                  </View>
                </View>
                <Text
                  numberOfLines={1}
                  style={[styles.sheetSub, { color: colors.outline, fontFamily: fonts.mono }]}
                >
                  {t('guardPage.subtitle')}
                </Text>
              </View>
            </View>

            <Pressable
              testID="settings-sheet-close"
              accessibilityRole="button"
              accessibilityLabel="close-settings-sheet"
              onPress={close}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill },
              ]}
            >
              <MaterialSymbol name="close" size={16} color={colors.mutedForeground} />
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.sheetContent,
              { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
            ]}
          >
            <SettingsGuardView embedded onNavigateAway={close} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdropDismiss: { flex: 1, width: '100%' },
  sheet: {
    width: '100%',
    maxWidth: 430,
    maxHeight: '90%',
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  handleWrap: { alignItems: 'center', paddingTop: 10, paddingBottom: 6 },
  handle: { width: 36, height: 3.5, borderRadius: 999 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1, minWidth: 0 },
  iconBadge: {
    width: 30,
    height: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleCol: { flex: 1, minWidth: 0, gap: 1 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sheetTitle: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  badge: { paddingHorizontal: 6, paddingVertical: 1.5, flexShrink: 0 },
  badgeText: { fontSize: 9, fontWeight: '700' },
  sheetSub: { fontSize: 10 },
  closeBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  sheetContent: { paddingTop: 12 },
});
