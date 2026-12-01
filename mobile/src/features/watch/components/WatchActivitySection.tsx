import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type {
  ActiveWatchChain,
  WatchActivityFilter,
  WatchActivityList,
  WatchedWallet,
  WatchedWalletEvent,
} from '@snk/contracts';
import { LoadingPanel } from '@/components/ui/StateBanner';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime } from '@/utils/format';
import { resolveCoverageI18nKey, resolveWatchActivityError } from '../utils/watchActivity';
import { WatchActivityDateBar } from './WatchActivityDateBar';
import { WatchActivityEventRow } from './WatchActivityEventRow';
import {
  WatchActivityErrorCard,
  WatchActivityStatusBanner,
  WatchActivityWarningBanner,
} from './WatchActivityStateCards';
import {
  WatchActivitySectionHeader,
  WatchActivityTableHeader,
} from './WatchActivityTableHeader';
import { watchActivityStyles as styles } from './watchActivityStyles';

const FILTERS: WatchActivityFilter[] = ['TRADE', 'BUY', 'SELL', 'ALL'];

export interface WatchActivitySectionProps {
  chain: ActiveWatchChain;
  selectedWallet: WatchedWallet | null;
  direction: WatchActivityFilter;
  date: string;
  onChangeDirection: (next: WatchActivityFilter) => void;
  onChangeDate: (next: string) => void;
  firstPage?: WatchActivityList;
  items: WatchedWalletEvent[];
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  onRefresh: () => void;
  onLoadMore: () => void;
  onNotify: (message: string) => void;
}

export function WatchActivitySection({
  chain,
  selectedWallet,
  direction,
  date,
  onChangeDirection,
  onChangeDate,
  firstPage,
  items,
  isPending,
  isFetching,
  isError,
  error,
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  onRefresh,
  onLoadMore,
  onNotify,
}: WatchActivitySectionProps) {
  const { t } = useTranslation();
  const { colors, radius } = useAppTheme();

  const state = firstPage?.state;
  const errorInfo = isError ? resolveWatchActivityError(error) : null;
  const showEventList = !isPending && !isError && items.length > 0 && state !== 'NO_WALLETS';

  return (
    <View
      testID="watch-activity-section"
      style={[
        styles.section,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.hairline,
          borderRadius: radius.lg,
        },
      ]}
    >
      <WatchActivitySectionHeader
        chain={chain}
        selectedWallet={selectedWallet}
        activitySummary={{
          isPending,
          isError,
          isRpcUnset: Boolean(errorInfo?.isRpcUnset),
          state,
          count: items.length,
          hasNextPage,
        }}
        isFetching={isFetching}
        onRefresh={onRefresh}
      />

      <View
        testID="watch-activity-filters"
        style={[
          styles.filterBar,
          {
            backgroundColor: colors.surfaceLowest,
            borderColor: colors.hairline,
            borderRadius: radius.md,
          },
        ]}
      >
        {FILTERS.map((filter) => {
          const selected = direction === filter;
          return (
            <Pressable
              key={filter}
              testID={`watch-activity-filter-${filter}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChangeDirection(filter)}
              style={[
                styles.filterBtn,
                {
                  borderRadius: radius.sm,
                  backgroundColor: selected ? colors.primarySoft : 'transparent',
                  borderWidth: selected ? 1 : 0,
                  borderColor: selected ? colors.hairlinePrimary : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.filterBtnText,
                  { color: selected ? colors.primary : colors.mutedForeground },
                ]}
              >
                {t(`watch.activity.filters.${filter}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <WatchActivityDateBar date={date} onChangeDate={onChangeDate} />

      {firstPage && !isError && state !== 'NO_WALLETS' ? (
        <View style={styles.metaBar}>
          <Text numberOfLines={2} style={[styles.metaText, { color: colors.outline }]}>
            {t(resolveCoverageI18nKey(firstPage.coverage))}
            {firstPage.fetchedAt
              ? ` · ${t('watch.activity.updatedAt', { time: formatRelativeTime(firstPage.fetchedAt) })}`
              : ''}
          </Text>
        </View>
      ) : null}

      {isPending ? <LoadingPanel label={t('watch.activity.loading')} /> : null}

      {!isPending && isError && errorInfo ? (
        <WatchActivityErrorCard error={error} errorInfo={errorInfo} onRetry={onRefresh} />
      ) : null}

      {!isPending && !isError && firstPage?.warningCode ? (
        <WatchActivityWarningBanner warningCode={firstPage.warningCode} onRetry={onRefresh} />
      ) : null}

      {!isPending && !isError ? (
        <WatchActivityStatusBanner state={state} direction={direction} itemCount={items.length} />
      ) : null}

      {showEventList ? (
        <View testID="watch-activity-list" style={styles.eventList}>
          <View
            testID="watch-activity-table"
            style={[
              styles.tableFrame,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.hairline,
                borderRadius: radius.md,
              },
            ]}
          >
            <WatchActivityTableHeader />
            {items.map((event, idx) => (
              <WatchActivityEventRow
                key={event.id}
                event={event}
                isLast={idx === items.length - 1}
                onNotify={onNotify}
              />
            ))}
          </View>

          {isFetchNextPageError ? (
            <View
              testID="watch-activity-load-more-error"
              accessibilityRole="alert"
              style={[
                styles.errorCard,
                {
                  backgroundColor: colors.surfaceContainer,
                  borderColor: colors.destructive,
                  borderRadius: radius.md,
                },
              ]}
            >
              <Text style={[styles.statusBody, { color: colors.destructive }]}>
                {t('watch.activity.loadMoreError')}
              </Text>
            </View>
          ) : null}

          {hasNextPage ? (
            <Pressable
              testID="watch-activity-load-more-btn"
              accessibilityRole="button"
              disabled={isFetchingNextPage}
              onPress={onLoadMore}
              style={[
                styles.loadMoreBtn,
                {
                  backgroundColor: colors.surfaceHigh,
                  borderColor: colors.hairline,
                  borderRadius: radius.md,
                  opacity: isFetchingNextPage ? 0.65 : 1,
                },
              ]}
            >
              <Text style={[styles.loadMoreText, { color: colors.primary }]}>
                {isFetchingNextPage
                  ? t('watch.activity.loadingMore')
                  : t('watch.activity.loadMore')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
