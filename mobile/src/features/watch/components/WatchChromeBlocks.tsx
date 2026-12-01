import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { WatchActivityList } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { watchStyles as styles } from './watchStyles';

export interface WatchActivityStatSummary {
  isPending: boolean;
  isError: boolean;
  isRpcUnset: boolean;
  state?: WatchActivityList['state'];
  count: number;
  hasNextPage: boolean;
}

export function WatchConsoleHeader({
  count,
  limit,
  isSuccess,
  onBack,
}: {
  count: number;
  limit: number;
  isSuccess: boolean;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View style={styles.headerRow}>
      <View style={styles.headerLeft}>
        <Pressable
          testID="watch-back-btn"
          accessibilityRole="button"
          accessibilityLabel={t('watch.parentCrumb')}
          onPress={onBack}
          style={[
            styles.backBtn,
            {
              backgroundColor: colors.surfaceHigh,
              borderColor: colors.hairline,
              borderRadius: radius.md,
            },
          ]}
        >
          <MaterialSymbol name="arrow_back" size={18} color={colors.foreground} />
        </Pressable>
        <View style={styles.flexCol}>
          <View style={styles.titleLine}>
            <Text
              numberOfLines={1}
              style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}
            >
              {t('watch.title')}
            </Text>
            <View
              style={[
                styles.quotaPill,
                {
                  backgroundColor: colors.surfaceLow,
                  borderColor: colors.hairline,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <View
                style={[
                  styles.liveDot,
                  { backgroundColor: count > 0 ? colors.emerald : colors.outlineVariant },
                ]}
              />
              <Text
                testID="watch-stat-tracked-value"
                style={[
                  styles.quotaText,
                  tabularNumStyle,
                  { color: colors.mutedForeground, fontFamily: fonts.mono },
                ]}
              >
                {isSuccess ? `${count}/${limit}` : '—'}
              </Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

export function WatchEmptyWalletsCard({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View
      testID="watch-empty-state"
      style={[
        styles.emptyCard,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.hairline,
          borderRadius: radius.xl,
        },
      ]}
    >
      <View
        style={[
          styles.emptyIconWrap,
          {
            backgroundColor: colors.primarySoft,
            borderColor: colors.hairlinePrimary,
            borderRadius: radius.pill,
          },
        ]}
      >
        <MaterialSymbol name="visibility" size={21} color={colors.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
        {t('watch.empty.title')}
      </Text>
      <Text style={[styles.emptyBody, { color: colors.mutedForeground }]}>
        {t('watch.empty.body')}
      </Text>
      <Pressable
        testID="watch-empty-add-btn"
        accessibilityRole="button"
        onPress={onAdd}
        style={[styles.primaryBtn, { backgroundColor: colors.primary, borderRadius: radius.pill }]}
      >
        <MaterialSymbol name="add" size={16} color={colors.primaryForeground} />
        <Text style={[styles.primaryBtnText, { color: colors.primaryForeground }]}>
          {t('watch.empty.cta')}
        </Text>
      </Pressable>
    </View>
  );
}

export function WatchFeedStatusPill({ activity }: { activity: WatchActivityStatSummary }) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  let label = t('watch.stats.loading');
  let fg = colors.secondary;
  let bg = colors.secondarySoft;

  if (activity.isError) {
    label = activity.isRpcUnset ? t('watch.stats.rpcUnset') : t('watch.stats.error');
    fg = colors.destructive;
    bg = colors.destructiveSoft;
  } else if (!activity.isPending) {
    if (activity.state === 'NO_WALLETS') {
      label = t('watch.stats.noWallets');
      fg = colors.outline;
      bg = colors.surfaceHigh;
    } else if (activity.state === 'COLLECTING') {
      label = t('watch.stats.collecting');
      fg = colors.primary;
      bg = colors.primarySoft;
    } else if (activity.state === 'EMPTY' || activity.count === 0) {
      label = t('watch.stats.empty');
      fg = colors.mutedForeground;
      bg = colors.surfaceHigh;
    } else {
      label = activity.hasNextPage
        ? t('watch.stats.readyCountMore', { count: activity.count })
        : t('watch.stats.readyCount', { count: activity.count });
      fg = colors.emerald;
      bg = colors.emeraldContainer;
    }
  }

  return (
    <View
      style={[
        styles.countPill,
        {
          backgroundColor: bg,
          borderRadius: radius.pill,
          paddingHorizontal: 7,
          paddingVertical: 2,
        },
      ]}
    >
      <Text
        testID="watch-stat-feed-value"
        numberOfLines={1}
        style={[styles.countPillText, tabularNumStyle, { color: fg, fontFamily: fonts.mono }]}
      >
        {label}
      </Text>
    </View>
  );
}

export function WatchTrackedSectionHeader({
  count,
  isSuccess,
  onAdd,
}: {
  count: number;
  isSuccess: boolean;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View style={styles.sectionHeaderRow}>
      <View style={styles.sectionTitleGroup}>
        <Text numberOfLines={1} style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
          {t('watch.sections.walletsTitle')}
        </Text>
        <View
          style={[
            styles.liveDot,
            { backgroundColor: count > 0 ? colors.emerald : colors.outlineVariant },
          ]}
        />
        {isSuccess ? (
          <View
            style={[
              styles.countPill,
              { backgroundColor: colors.primarySoft, borderRadius: radius.pill },
            ]}
          >
            <Text style={[styles.countPillText, { color: colors.primary, fontFamily: fonts.mono }]}>
              {count}
            </Text>
          </View>
        ) : null}
      </View>
      <Pressable
        testID="watch-kol-rail-add-btn"
        accessibilityRole="button"
        accessibilityLabel={t('watch.addWallet')}
        hitSlop={4}
        onPress={onAdd}
        style={[
          styles.sectionAddBtn,
          {
            backgroundColor: colors.primarySoft,
            borderColor: colors.hairlinePrimary,
            borderRadius: radius.pill,
          },
        ]}
      >
        <MaterialSymbol name="add" size={13} color={colors.primary} />
        <Text style={[styles.sectionAddBtnText, { color: colors.primary }]}>
          {t('watch.addShort')}
        </Text>
      </Pressable>
    </View>
  );
}
