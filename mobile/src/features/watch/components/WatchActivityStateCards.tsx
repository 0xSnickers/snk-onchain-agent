import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { WatchActivityFilter, WatchActivityList } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { getErrorMessage } from '@/core/http/apiError';
import { useAppTheme } from '@/theme/useAppTheme';
import type { WatchActivityErrorInfo } from '../utils/watchActivity';
import { watchActivityStyles as styles } from './watchActivityStyles';

export function WatchActivityErrorCard({
  error,
  errorInfo,
  onRetry,
}: {
  error: unknown;
  errorInfo: WatchActivityErrorInfo;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const errorMessage = errorInfo.i18nKey
    ? t(errorInfo.i18nKey)
    : getErrorMessage(error, t('watch.activity.errors.generic'));

  return (
    <View
      testID="watch-activity-error"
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
      <View style={styles.errorTopRow}>
        <View style={styles.errorCodeRow}>
          <MaterialSymbol name="warning" size={15} color={colors.destructive} />
          <Text
            numberOfLines={1}
            style={[styles.errorCodeText, { color: colors.destructive, fontFamily: fonts.mono }]}
          >
            {errorInfo.code}
          </Text>
        </View>
        <Pressable
          testID="watch-activity-retry-btn"
          accessibilityRole="button"
          onPress={onRetry}
          style={[
            styles.retryBtn,
            { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill },
          ]}
        >
          <MaterialSymbol name="sync" size={12} color={colors.primary} />
          <Text style={[styles.retryBtnText, { color: colors.primary }]}>
            {t('watch.activity.retry')}
          </Text>
        </Pressable>
      </View>
      <Text style={[styles.statusBody, { color: colors.foreground }]}>{errorMessage}</Text>
    </View>
  );
}

export function WatchActivityWarningBanner({
  warningCode,
  onRetry,
}: {
  warningCode: string;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const message =
    warningCode === 'WATCH_RPC_RATE_LIMITED'
      ? t('watch.activity.errors.rpcRateLimited')
      : t('watch.activity.errors.generic');

  return (
    <View
      testID="watch-activity-warning"
      accessibilityRole="alert"
      style={[
        styles.errorCard,
        {
          backgroundColor: colors.surfaceContainer,
          borderColor: colors.amber,
          borderRadius: radius.md,
        },
      ]}
    >
      <View style={styles.errorTopRow}>
        <View style={styles.errorCodeRow}>
          <MaterialSymbol name="warning" size={14} color={colors.amber} />
          <Text
            numberOfLines={1}
            style={[styles.errorCodeText, { color: colors.amber, fontFamily: fonts.mono }]}
          >
            {warningCode}
          </Text>
        </View>
        <Pressable
          testID="watch-activity-warning-retry-btn"
          accessibilityRole="button"
          onPress={onRetry}
          style={[
            styles.retryBtn,
            { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill },
          ]}
        >
          <MaterialSymbol name="sync" size={12} color={colors.primary} />
          <Text style={[styles.retryBtnText, { color: colors.primary }]}>
            {t('watch.activity.retry')}
          </Text>
        </Pressable>
      </View>
      <Text style={[styles.statusBody, { color: colors.mutedForeground }]}>{message}</Text>
    </View>
  );
}

export function WatchActivityStatusBanner({
  state,
  direction,
  itemCount,
}: {
  state?: WatchActivityList['state'];
  direction: WatchActivityFilter;
  itemCount: number;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useAppTheme();

  if (state === 'NO_WALLETS') {
    return (
      <View
        testID="watch-activity-no-wallets"
        style={[
          styles.statusCard,
          {
            backgroundColor: colors.surfaceContainer,
            borderColor: colors.hairline,
            borderRadius: radius.md,
          },
        ]}
      >
        <View style={styles.statusHeadRow}>
          <MaterialSymbol name="psychology" size={15} color={colors.outline} />
          <Text style={[styles.statusTitle, { color: colors.foreground }]}>
            {t('watch.activity.states.noWalletsTitle')}
          </Text>
        </View>
        <Text style={[styles.statusBody, { color: colors.mutedForeground }]}>
          {t('watch.activity.states.noWalletsBody')}
        </Text>
      </View>
    );
  }

  if (state === 'COLLECTING') {
    // When cached rows are already rendered, keep only the subtle header Syncing pill
    // instead of displaying a large loading card above the populated Activity list.
    if (itemCount > 0) return null;
    return (
      <View
        testID="watch-activity-collecting"
        style={[
          styles.statusCard,
          {
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 18,
            backgroundColor: colors.surfaceContainer,
            borderColor: colors.hairlinePrimary,
            borderRadius: radius.md,
          },
        ]}
      >
        <View style={[styles.statusHeadRow, { justifyContent: 'center' }]}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.statusTitle, { color: colors.primary, textAlign: 'center' }]}>
            {t('watch.activity.states.collectingTitle')}
          </Text>
        </View>
        <Text style={[styles.statusBody, { color: colors.mutedForeground, textAlign: 'center' }]}>
          {t('watch.activity.states.collectingBody')}
        </Text>
      </View>
    );
  }

  if (state === 'EMPTY' || (state === 'READY' && itemCount === 0)) {
    return (
      <View
        testID="watch-activity-empty"
        style={[
          styles.statusCard,
          {
            backgroundColor: colors.surfaceContainer,
            borderColor: colors.hairline,
            borderRadius: radius.md,
          },
        ]}
      >
        <View style={styles.statusHeadRow}>
          <MaterialSymbol name="filter_alt" size={15} color={colors.secondary} />
          <Text style={[styles.statusTitle, { color: colors.foreground }]}>
            {direction === 'ALL'
              ? t('watch.activity.states.emptyAllTitle')
              : t('watch.activity.states.emptyTradeTitle')}
          </Text>
        </View>
        <Text style={[styles.statusBody, { color: colors.mutedForeground }]}>
          {direction === 'ALL'
            ? t('watch.activity.states.emptyAllBody')
            : t('watch.activity.states.emptyTradeBody')}
        </Text>
      </View>
    );
  }

  return null;
}
