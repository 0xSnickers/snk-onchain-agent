import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '@/theme/useAppTheme';
import { tokenDetailStyles as styles } from './tokenDetailStyles';

export function TokenMarkToggleBar({
  showKol,
  showMigration,
  kolCount,
  hasMigration,
  onToggleKol,
  onToggleMigration,
}: {
  showKol: boolean;
  showMigration: boolean;
  kolCount: number;
  hasMigration: boolean;
  onToggleKol: () => void;
  onToggleMigration: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View testID="token-mark-toggles" style={styles.markToggleBar}>
      <View style={styles.markChipGroup}>
        <Pressable
          testID="token-toggle-kol"
          accessibilityRole="button"
          accessibilityState={{ selected: showKol }}
          onPress={onToggleKol}
          style={[
            styles.markChip,
            {
              backgroundColor: showKol ? colors.emeraldContainer : colors.surfaceLow,
              borderColor: showKol ? 'rgba(52, 211, 153, 0.45)' : colors.hairline,
              borderRadius: radius.pill,
            },
          ]}
        >
          <View style={[styles.markDot, { backgroundColor: showKol ? colors.emerald : colors.outline }]} />
          <Text
            style={[
              styles.markChipText,
              { color: showKol ? colors.emerald : colors.mutedForeground, fontFamily: fonts.mono },
            ]}
          >
            {kolCount > 0 ? `KOL (${kolCount})` : 'KOL'}
          </Text>
        </Pressable>

        <Pressable
          testID="token-toggle-migration"
          accessibilityRole="button"
          accessibilityState={{ selected: showMigration }}
          onPress={onToggleMigration}
          style={[
            styles.markChip,
            {
              backgroundColor: showMigration ? colors.primarySoft : colors.surfaceLow,
              borderColor: showMigration ? colors.hairlinePrimary : colors.hairline,
              borderRadius: radius.pill,
            },
          ]}
        >
          <View style={[styles.markDot, { backgroundColor: showMigration ? colors.primary : colors.outline }]} />
          <Text
            style={[
              styles.markChipText,
              { color: showMigration ? colors.primary : colors.mutedForeground, fontFamily: fonts.mono },
            ]}
          >
            M{hasMigration ? ' · 1' : ''}
          </Text>
        </Pressable>
      </View>
      <Text numberOfLines={1} style={[styles.markHintText, { color: colors.outline, fontFamily: fonts.mono }]}>
        {t('tokenDetail.marks.legend')}
      </Text>
    </View>
  );
}
