import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { WalletStatus } from '@snk/contracts';
import { AppApiError } from '@/core/http/apiError';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { QrMatrixGraphic } from '@/components/ui/QrMatrixGraphic';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { webGlow, webGradient } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import type { EffectiveConnectState } from '../utils/bawConnect';
import { sessionConnectStyles as styles } from './sessionConnectStyles';

export interface ConnectQrCardProps {
  data?: WalletStatus;
  isInitialLoading: boolean;
  effectiveState: EffectiveConnectState;
  statusLabel: string;
  statusBadgeColor: string;
  showActiveQr: boolean;
  validLoginUrl: string | null;
  invalidLoginUrl: boolean;
  countdown: string | null;
  statusQueryError: unknown;
  mutationError: unknown;
  onRefresh: () => void;
  onGenerateQr: () => void;
  onCopyText: (value: string) => void;
}

export function ConnectQrCard({
  data,
  isInitialLoading,
  effectiveState,
  statusLabel,
  statusBadgeColor,
  showActiveQr,
  validLoginUrl,
  invalidLoginUrl,
  countdown,
  statusQueryError,
  mutationError,
  onRefresh,
  onGenerateQr,
  onCopyText,
}: ConnectQrCardProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const login = data?.login ?? null;

  return (
    <View
      style={[
        styles.qrVaultCard,
        { backgroundColor: colors.surfaceLow, borderRadius: radius.xl },
        webGradient(
          'linear-gradient(180deg, rgba(221, 183, 255, 0.06) 0%, #1b1b24 45%, rgba(183, 109, 255, 0.10) 100%)',
        ),
        webGlow('0 8px 28px rgba(0, 0, 0, 0.46)'),
      ]}
    >
      <View style={styles.statusHeader}>
        <View style={styles.statusChipWrap} testID="connect-status-badge">
          <View style={[styles.dot, { backgroundColor: statusBadgeColor }]} />
          <Text style={[styles.statusLabel, { color: colors.mutedForeground }]}>
            {t('connect.statusLabel')}:
          </Text>
          <Text style={[styles.statusVal, { color: statusBadgeColor, fontFamily: fonts.mono }]}>
            {statusLabel}
          </Text>
        </View>
        <Pressable
          testID="connect-refresh-btn"
          accessibilityRole="button"
          onPress={onRefresh}
          style={styles.inlineRefresh}
        >
          <MaterialSymbol name="sync" size={14} color={colors.outline} />
          <Text style={[styles.refreshText, { color: colors.outline, fontFamily: fonts.mono }]}>
            {t('connect.refreshStatus')}
          </Text>
        </Pressable>
      </View>

      {isInitialLoading ? (
        <LoadingPanel />
      ) : effectiveState === 'CONNECTED' ? (
        <View style={styles.stateBlock}>
          <View style={[styles.stateIconCircle, { backgroundColor: colors.emeraldContainer }]}>
            <MaterialSymbol name="verified_user" size={34} color={colors.emerald} />
          </View>
          <Text style={[styles.stateHeading, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('connect.connectedTitle')}
          </Text>
          <Text style={[styles.stateHint, { color: colors.mutedForeground }]}>
            {t('connect.connectedSubtitle')}
          </Text>
        </View>
      ) : showActiveQr && validLoginUrl ? (
        <View style={styles.qrActiveBlock}>
          <QrMatrixGraphic value={validLoginUrl} size={184} variant="scanner" />
          {login?.pairingCode ? (
            <Pressable
              testID="connect-pairing-code"
              accessibilityRole="button"
              accessibilityLabel={t('connect.copyPairingCode')}
              onPress={() => onCopyText(login.pairingCode!)}
              style={[styles.pairingPill, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
            >
              <Text style={[styles.pairingLabel, { color: colors.mutedForeground }]}>
                {t('connect.pairingCodeLabel')}
              </Text>
              <Text style={[styles.pairingCode, { color: colors.primary, fontFamily: fonts.mono }]}>
                {login.pairingCode}
              </Text>
              <MaterialSymbol name="content_copy" size={13} color={colors.primary} />
            </Pressable>
          ) : null}
          <View style={styles.pollingRow}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text testID="connect-countdown" style={[styles.countdownText, { color: colors.primary, fontFamily: fonts.mono }]}>
              {countdown ? t('connect.expiresIn', { time: countdown }) : statusLabel}
            </Text>
          </View>
          <Text style={[styles.stateHint, { color: colors.mutedForeground }]}>
            {t('connect.pollingHint')}
          </Text>
        </View>
      ) : invalidLoginUrl ? (
        <View style={styles.fullWidth}>
          <ErrorPanel
            error={new AppApiError(t('connect.invalidUrlError'), { code: 'INVALID_LOGIN_URL' })}
            onRetry={onGenerateQr}
          />
        </View>
      ) : effectiveState === 'EXPIRED' ? (
        <View style={styles.stateBlock} testID="connect-expired-banner">
          <View style={[styles.stateIconCircle, { backgroundColor: colors.amberContainer }]}>
            <MaterialSymbol name="timer" size={32} color={colors.amber} />
          </View>
          <Text style={[styles.stateHeading, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('connect.expiredTitle')}
          </Text>
          <Text style={[styles.stateHint, { color: colors.mutedForeground }]}>
            {t('connect.expiredHint')}
          </Text>
        </View>
      ) : effectiveState === 'FAILED' ? (
        <View style={styles.fullWidth} testID="connect-failed-banner">
          <ErrorPanel
            error={
              new AppApiError(login?.error || t('connect.failedFallback'), {
                code: login?.errorCode || 'AUTH_VERIFY_FAILED',
              })
            }
            onRetry={onGenerateQr}
          />
        </View>
      ) : effectiveState === 'WAITING' || effectiveState === 'CREATING' || effectiveState === 'VERIFIED' ? (
        <LoadingPanel
          label={
            effectiveState === 'VERIFIED'
              ? t('connect.verifiedSyncHint')
              : effectiveState === 'CREATING'
                ? t('connect.creatingHint')
                : t('connect.generatingQr')
          }
        />
      ) : (
        <View style={styles.stateBlock}>
          <QrMatrixGraphic value="" size={148} variant="scanner" />
          <Text style={[styles.stateHint, { color: colors.mutedForeground }]}>
            {t('connect.unconnectedHint')}
          </Text>
        </View>
      )}

      {data?.statusError ? (
        <View style={styles.fullWidth} testID="connect-status-warning">
          <ErrorPanel
            error={new AppApiError(data.statusError.message, { code: data.statusError.code })}
            onRetry={onRefresh}
          />
        </View>
      ) : null}
      {statusQueryError ? (
        <View style={styles.fullWidth}>
          <ErrorPanel error={statusQueryError} onRetry={onRefresh} />
        </View>
      ) : null}
      {mutationError ? (
        <View style={styles.fullWidth}>
          <ErrorPanel error={mutationError} />
        </View>
      ) : null}
    </View>
  );
}
