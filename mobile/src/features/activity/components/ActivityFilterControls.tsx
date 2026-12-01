import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import type { ActivityTypeFilter } from '../api/activityApi';

export type ActivitySourceTab = 'all' | 'wallet' | 'runs';

const SOURCE_TABS: readonly ActivitySourceTab[] = ['all', 'wallet', 'runs'];
const TYPE_FILTERS: readonly ActivityTypeFilter[] = ['ALL', 'MINT', 'TRADE', 'TRANSFER', 'CONTRACT'];

interface ActivityFilterControlsProps {
  sourceTab: ActivitySourceTab;
  onChangeSource: (tab: ActivitySourceTab) => void;
  typeFilter: ActivityTypeFilter;
  onChangeType: (type: ActivityTypeFilter) => void;
  showTypeFilters: boolean;
}

export function ActivityFilterControls({
  sourceTab,
  onChangeSource,
  typeFilter,
  onChangeType,
  showTypeFilters,
}: ActivityFilterControlsProps) {
  const { t } = useTranslation();
  const { colors, radius } = useAppTheme();

  return (
    <View style={styles.stack}>
      <View
        testID="activity-source-filter-bar"
        style={[
          styles.segmentedBar,
          { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg },
        ]}
      >
        {SOURCE_TABS.map((tab) => {
          const active = sourceTab === tab;
          return (
            <Pressable
              key={tab}
              testID={`activity-source-tab-${tab}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onChangeSource(tab)}
              style={[
                styles.segmentBtn,
                {
                  borderRadius: radius.md,
                  backgroundColor: active ? colors.surfaceHigh : 'transparent',
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.segmentText,
                  {
                    color: active ? colors.primary : colors.mutedForeground,
                    fontWeight: active ? '600' : '500',
                  },
                ]}
              >
                {t(`activity.sources.${tab}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {showTypeFilters || typeFilter !== 'ALL' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
          {TYPE_FILTERS.map((type) => {
            const selected = typeFilter === type;
            return (
              <Pressable
                key={type}
                testID={`activity-type-filter-${type}`}
                onPress={() => onChangeType(type)}
                style={[
                  styles.filterPill,
                  {
                    borderRadius: radius.pill,
                    backgroundColor: selected ? colors.primary : colors.surfaceHigh,
                  },
                  selected ? webGlow('0 0 12px rgba(221, 183, 255, 0.35)') : null,
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    { color: selected ? colors.primaryForeground : colors.mutedForeground },
                  ]}
                >
                  {t(`activity.types.${type}`)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  segmentedBar: { flexDirection: 'row', padding: 3.5, gap: 4, borderWidth: 1 },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6.5,
    paddingHorizontal: 6,
  },
  segmentText: { fontSize: 11.5 },
  pillRow: { gap: 6 },
  filterPill: { paddingHorizontal: 11, paddingVertical: 6 },
  filterPillText: { fontSize: 11, fontWeight: '600' },
});
