import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '@/theme/useAppTheme';
import { watchRadarStyles as styles } from './watchRadarStyles';

export type RadarWindowMinutes = 15 | 60 | 360 | 1440;
export type RadarMinWallets = 2 | 3;

const WINDOW_OPTIONS: { value: RadarWindowMinutes; key: 'm15' | 'h1' | 'h6' | 'h24' }[] = [
  { value: 15, key: 'm15' },
  { value: 60, key: 'h1' },
  { value: 360, key: 'h6' },
  { value: 1440, key: 'h24' },
];

const MIN_WALLET_OPTIONS: { value: RadarMinWallets; key: 'two' | 'three' }[] = [
  { value: 2, key: 'two' },
  { value: 3, key: 'three' },
];

export interface WatchRadarFiltersProps {
  windowMinutes: RadarWindowMinutes;
  minWallets: RadarMinWallets;
  onChangeWindow: (value: RadarWindowMinutes) => void;
  onChangeMinWallets: (value: RadarMinWallets) => void;
}

export function WatchRadarFilters({
  windowMinutes,
  minWallets,
  onChangeWindow,
  onChangeMinWallets,
}: WatchRadarFiltersProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View style={styles.filterBar}>
      <View
        style={[
          styles.windowRail,
          { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md },
        ]}
      >
        {WINDOW_OPTIONS.map((opt) => {
          const active = windowMinutes === opt.value;
          return (
            <Pressable
              key={opt.value}
              testID={`watch-radar-window-${opt.value}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onChangeWindow(opt.value)}
              style={[
                styles.windowBtn,
                {
                  borderRadius: radius.sm,
                  backgroundColor: active ? colors.primarySoft : 'transparent',
                  borderColor: active ? colors.hairlinePrimary : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.windowText,
                  { color: active ? colors.primary : colors.mutedForeground, fontFamily: fonts.mono },
                ]}
              >
                {t(`watch.radar.windows.${opt.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View
        style={[
          styles.minRail,
          { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md },
        ]}
      >
        {MIN_WALLET_OPTIONS.map((opt) => {
          const active = minWallets === opt.value;
          return (
            <Pressable
              key={opt.value}
              testID={`watch-radar-min-${opt.value}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onChangeMinWallets(opt.value)}
              style={[
                styles.minBtn,
                {
                  borderRadius: radius.sm,
                  backgroundColor: active ? colors.emeraldContainer : 'transparent',
                  borderColor: active ? 'rgba(52, 211, 153, 0.45)' : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.minText,
                  { color: active ? colors.emerald : colors.mutedForeground, fontFamily: fonts.mono },
                ]}
              >
                {t(`watch.radar.minWallets.${opt.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
