import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ActiveWatchChain, WatchedWallet } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useAppTheme } from '@/theme/useAppTheme';
import { shortAddress } from '@/utils/format';
import { sanitizeUntrustedText } from '../utils/watchAddress';
import { WatchFeedStatusPill, type WatchActivityStatSummary } from './WatchChromeBlocks';
import { watchActivityStyles as styles } from './watchActivityStyles';

export function WatchActivitySectionHeader({
  chain,
  selectedWallet,
  activitySummary,
  isFetching,
  onRefresh,
}: {
  chain: ActiveWatchChain;
  selectedWallet: WatchedWallet | null;
  activitySummary: WatchActivityStatSummary;
  isFetching: boolean;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const safeLabel = selectedWallet ? sanitizeUntrustedText(selectedWallet.label) : '';
  const scopeLabel = selectedWallet
    ? safeLabel || shortAddress(selectedWallet.address)
    : chain === 'solana'
      ? 'SOL'
      : 'BSC';

  return (
    <View style={styles.headerRow}>
      <View style={styles.titleGroup}>
        <MaterialSymbol name="bolt" size={16} color={colors.secondary} />
        <Text
          numberOfLines={1}
          style={[styles.sectionTitle, { color: colors.foreground, fontFamily: fonts.heading }]}
        >
          {t('watch.activity.sectionTitle')}
        </Text>
        {selectedWallet ? (
          <View
            testID="watch-activity-kol-scope"
            style={[
              styles.kolScopePill,
              {
                backgroundColor: colors.primarySoft,
                borderColor: colors.hairlinePrimary,
                borderRadius: radius.pill,
              },
            ]}
          >
            <View style={[styles.kolScopeDot, { backgroundColor: colors.emerald }]} />
            <Text
              numberOfLines={1}
              style={[styles.kolScopeText, { color: colors.primary, fontFamily: fonts.mono }]}
            >
              {scopeLabel}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.headerRightGroup}>
        <WatchFeedStatusPill activity={activitySummary} />
        <Pressable
          testID="watch-activity-refresh-btn"
          accessibilityRole="button"
          accessibilityLabel={t('watch.activity.refresh')}
          disabled={isFetching}
          onPress={onRefresh}
          style={[
            styles.refreshBtn,
            {
              backgroundColor: colors.surfaceHigh,
              borderColor: colors.hairline,
              borderRadius: radius.md,
              opacity: isFetching ? 0.65 : 1,
            },
          ]}
        >
          <MaterialSymbol name="sync" size={13} color={colors.primary} />
          <Text style={[styles.refreshBtnText, { color: colors.primary }]}>
            {isFetching ? t('watch.activity.refreshing') : t('watch.activity.refresh')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function WatchActivityTableHeader() {
  const { t } = useTranslation();
  const { colors } = useAppTheme();

  return (
    <View
      testID="watch-activity-table-header"
      style={[
        styles.listHeaderRow,
        {
          backgroundColor: colors.surfaceLowest,
          borderBottomColor: colors.hairline,
        },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[styles.headerText, styles.listHeaderLeft, { color: colors.outline }]}
      >
        {t('watch.activity.columns.type')} · {t('watch.activity.columns.token')} /{' '}
        {t('watch.activity.columns.amount')}
      </Text>
      <Text
        numberOfLines={1}
        style={[styles.headerText, styles.listHeaderRight, { color: colors.outline }]}
      >
        {t('watch.activity.columns.totalUsd')} / {t('watch.activity.columns.age')}
      </Text>
      <View testID="watch-activity-header-action" style={styles.listHeaderAction}>
        <Text numberOfLines={1} style={[styles.headerText, { color: colors.outline }]}>
          {t('watch.activity.columns.action')}
        </Text>
      </View>
    </View>
  );
}
