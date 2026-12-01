import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatHoldingsFetchedAt } from '../utils/formatHoldingsFetchedAt';
import type { HoldingsStaleReason } from '../utils/holdingsFreshness';

interface WalletHoldingsStaleStripProps {
  visible: boolean;
  reason?: HoldingsStaleReason;
  /** Raw holdings snapshot fetchedAt; never Query dataUpdatedAt or Date.now(). */
  fetchedAt?: string | null;
  isRefetching?: boolean;
  onRetry: () => void;
}

export function WalletHoldingsStaleStrip({
  visible,
  reason = 'refresh_error',
  fetchedAt = null,
  isRefetching = false,
  onRetry,
}: WalletHoldingsStaleStripProps) {
  const { t } = useTranslation();
  const { colors, radius, spacing, fontSize } = useAppTheme();

  if (!visible) return null;

  const message =
    reason === 'expired' ? t('wallet.holdingsExpiredHint') : t('wallet.holdingsStaleHint');
  const sampledAt = formatHoldingsFetchedAt(fetchedAt);
  const sampledLabel =
    sampledAt == null ? null : t('wallet.holdingsSampledAt', { time: sampledAt });

  return (
    <View
      testID="wallet-holdings-stale-banner"
      accessibilityRole="alert"
      style={[
        styles.strip,
        {
          backgroundColor: colors.amberContainer,
          borderColor: colors.tertiary,
          borderRadius: radius.md,
          gap: spacing.sm,
          paddingHorizontal: spacing.sm,
          paddingVertical: spacing.sm,
        },
      ]}
    >
      <View testID="wallet-holdings-stale-left" style={[styles.left, { gap: spacing.xs }]}>
        <MaterialSymbol name="warning" size={fontSize.sm} color={colors.tertiary} />
        <View testID="wallet-holdings-stale-copy" style={[styles.copy, { gap: spacing.xs }]}>
          <Text
            style={[
              styles.text,
              { color: colors.tertiary, fontSize: fontSize.caps, lineHeight: fontSize.caps + 4 },
            ]}
          >
            {message}
          </Text>
          {sampledLabel ? (
            <Text
              testID="wallet-holdings-stale-fetched-at"
              style={[
                styles.sampledAt,
                {
                  color: colors.mutedForeground,
                  fontSize: fontSize.caps,
                  lineHeight: fontSize.caps + 4,
                },
              ]}
            >
              {sampledLabel}
            </Text>
          ) : null}
        </View>
      </View>
      <Pressable
        testID="wallet-holdings-stale-retry"
        accessibilityRole="button"
        accessibilityLabel={t('common.retry')}
        hitSlop={8}
        disabled={isRefetching}
        onPress={onRetry}
        style={[
          styles.retryBtn,
          {
            backgroundColor: colors.primarySoft,
            borderRadius: radius.pill,
            opacity: isRefetching ? 0.55 : 1,
            gap: spacing.xs,
            paddingHorizontal: spacing.sm,
            paddingVertical: spacing.xs,
          },
        ]}
      >
        <Text style={[styles.retryText, { color: colors.primary, fontSize: fontSize.caps }]}>
          {t('common.retry')}
        </Text>
        <MaterialSymbol name="sync" size={fontSize.xs} color={colors.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
  },
  copy: {
    flex: 1,
    flexShrink: 1,
  },
  text: {
    flexShrink: 1,
    fontWeight: '500',
  },
  sampledAt: {
    flexShrink: 1,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 32,
    flexShrink: 0,
  },
  retryText: {
    fontWeight: '600',
  },
});
