import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { isAppApiError } from '@/core/http/apiError';
import { useAppTheme } from '@/theme/useAppTheme';
import { MaterialSymbol } from './MaterialSymbol';

export type LoadingPanelVariant = 'section' | 'page';

export function LoadingPanel({
  label,
  variant = 'section',
  testID = 'loading-panel',
}: {
  label?: string;
  variant?: LoadingPanelVariant;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors, radius, spacing } = useAppTheme();
  const isPage = variant === 'page';
  return (
    <View
      testID={testID}
      accessibilityRole="progressbar"
      style={[
        styles.loadingBase,
        isPage
          ? styles.loadingPage
          : [
              styles.loadingSection,
              {
                backgroundColor: colors.surfaceLow,
                borderColor: colors.hairline,
                borderRadius: radius.xl,
              },
            ],
        {
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.xl,
        },
      ]}
    >
      <View testID={`${testID}-content`} style={styles.loadingContent}>
        <ActivityIndicator size={isPage ? 'large' : 'small'} color={colors.primary} />
        <Text style={[styles.subtleText, styles.centeredText, { color: colors.mutedForeground }]}>
          {label ?? t('common.loading')}
        </Text>
      </View>
    </View>
  );
}

export function ErrorPanel({
  error,
  fallback,
  onRetry,
}: {
  error: unknown;
  fallback?: string;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const { colors, radius, spacing, fonts } = useAppTheme();
  const code = isAppApiError(error) && error.code !== undefined ? String(error.code) : 'ERROR';
  const message =
    error instanceof Error && error.message ? error.message : (fallback ?? t('auth.unknownError'));

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.panel,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.destructive,
          borderRadius: radius.xl,
          padding: spacing.md,
        },
      ]}
    >
      <View style={styles.errorHeader}>
        <View style={styles.errorTitleWrap}>
          <MaterialSymbol name="warning" size={16} color={colors.destructive} />
          <Text
            style={[styles.codeBadge, { color: colors.destructive, fontFamily: fonts.mono }]}
          >
            {code}
          </Text>
        </View>
        {onRetry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.retry')}
            onPress={onRetry}
            style={[
              styles.retryBtn,
              { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill },
            ]}
          >
            <MaterialSymbol name="sync" size={13} color={colors.primary} />
            <Text style={[styles.retryText, { color: colors.primary }]}>{t('common.retry')}</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={[styles.messageText, { color: colors.foreground }]}>{message}</Text>
    </View>
  );
}

export function EmptyPanel({ message }: { message: string }) {
  const { colors, radius, spacing } = useAppTheme();
  return (
    <View
      style={[
        styles.panel,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.hairline,
          borderRadius: radius.xl,
          padding: spacing.lg,
        },
      ]}
    >
      <Text style={[styles.subtleText, { color: colors.outline }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderWidth: 1,
    gap: 8,
    alignItems: 'flex-start',
  },
  loadingBase: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingPage: {
    flex: 1,
    flexGrow: 1,
    minHeight: 280,
  },
  loadingSection: {
    borderWidth: 1,
    minHeight: 132,
  },
  loadingContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  centeredText: {
    textAlign: 'center',
  },
  errorHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  errorTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  codeBadge: {
    fontSize: 11,
    fontWeight: '700',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  retryText: {
    fontSize: 11,
    fontWeight: '600',
  },
  messageText: {
    fontSize: 12,
    lineHeight: 18,
  },
  subtleText: {
    fontSize: 12,
    lineHeight: 18,
  },
});
