import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { LoadingPanel } from '@/components/ui/StateBanner';
import { webBlurOrb, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { copyText, openExternalUrl } from '@/utils/platform';
import {
  useWalletSigninMutation,
  useWalletSignoutMutation,
  useWalletStatusQuery,
} from '../hooks/useWalletData';
import { useWalletUiStore } from '../store/walletUiStore';
import {
  formatCountdown,
  isOfficialBinanceLoginUrl,
  parseExpireAtMs,
  resolveEffectiveConnectState,
} from '../utils/bawConnect';
import { ConnectQrCard } from './ConnectQrCard';
import { ConnectedAddressesCard } from './ConnectedAddressesCard';
import { sessionConnectStyles as styles } from './sessionConnectStyles';

export function SessionConnectView({ pollIntervalMs }: { pollIntervalMs?: number } = {}) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const showToast = useWalletUiStore((state) => state.showToast);

  const statusQuery = useWalletStatusQuery({ poll: true, pollIntervalMs });
  const signinMutation = useWalletSigninMutation();
  const signoutMutation = useWalletSignoutMutation();

  const data = statusQuery.data;
  const login = data?.login ?? null;
  const expireAtMs = parseExpireAtMs(login?.expireAt);
  const [tickNow, setTickNow] = useState(() => Date.now());

  useEffect(() => {
    if (login?.state !== 'WAITING' || expireAtMs === null) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setTickNow(current);
      if (current >= expireAtMs) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [login?.state, expireAtMs]);

  const now = Math.max(tickNow, statusQuery.dataUpdatedAt);
  const effectiveState = resolveEffectiveConnectState(data, now);
  const rawLoginUrl = login?.urlForWeb;
  const validLoginUrl = isOfficialBinanceLoginUrl(rawLoginUrl) ? rawLoginUrl : null;
  const invalidLoginUrl = effectiveState === 'WAITING' && Boolean(rawLoginUrl) && !validLoginUrl;
  const showActiveQr = effectiveState === 'WAITING' && Boolean(validLoginUrl);
  const countdown = showActiveQr ? formatCountdown(expireAtMs, now) : null;

  const rawStatus = data?.status;
  const statusLabel = rawStatus
    ? t(`connect.statusText.${rawStatus}`, { defaultValue: rawStatus })
    : t('common.loading');
  const statusBadgeColor =
    effectiveState === 'CONNECTED'
      ? colors.emerald
      : effectiveState === 'EXPIRED' || effectiveState === 'FAILED' || invalidLoginUrl
        ? colors.destructive
        : colors.primary;

  const handleGenerateQr = () => {
    signoutMutation.reset();
    signinMutation.mutate();
  };

  const handleSignout = () => {
    signinMutation.reset();
    signoutMutation.mutate(undefined, {
      onSuccess: () => showToast(t('connect.signedOutToast')),
    });
  };

  const handleRefresh = () => {
    signinMutation.reset();
    signoutMutation.reset();
    void statusQuery.refetch();
  };

  const handleCopy = async (value: string) => {
    const ok = await copyText(value);
    showToast(ok ? t('shell.copied') : t('shell.copyFailed'));
  };

  const mutationError = signoutMutation.isError
    ? signoutMutation.error
    : signinMutation.isError
      ? signinMutation.error
      : null;

  if (statusQuery.isPending && !data) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="connect-page-loading" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.heroCenter}>
        <View style={[styles.topGlowOrb, { backgroundColor: colors.primarySoft }, webBlurOrb(44)]} pointerEvents="none" />
        <View style={[styles.topBadge, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}>
          <ChainIcon chain="bsc" size={13} rounded />
          <Text style={[styles.badgeText, { color: colors.foreground, fontFamily: fonts.mono }]}>BSC</Text>
          <Text style={[styles.badgeSep, { color: colors.outline }]}>·</Text>
          <ChainIcon chain="solana" size={13} rounded />
          <Text style={[styles.badgeText, { color: colors.foreground, fontFamily: fonts.mono }]}>SOL</Text>
          <Text style={[styles.badgeSep, { color: colors.outline }]}>·</Text>
          <Text style={[styles.badgeText, { color: colors.primary, fontFamily: fonts.mono }]}>
            {t('connect.badgeTag')}
          </Text>
        </View>
        <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
          {t('connect.title')}
        </Text>
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{t('connect.subtitle')}</Text>
      </View>

      <ConnectQrCard
        data={data}
        isInitialLoading={statusQuery.isPending && !data}
        effectiveState={effectiveState}
        statusLabel={statusLabel}
        statusBadgeColor={statusBadgeColor}
        showActiveQr={showActiveQr}
        validLoginUrl={validLoginUrl}
        invalidLoginUrl={invalidLoginUrl}
        countdown={countdown}
        statusQueryError={statusQuery.isError ? statusQuery.error : null}
        mutationError={mutationError}
        onRefresh={handleRefresh}
        onGenerateQr={handleGenerateQr}
        onCopyText={(val) => void handleCopy(val)}
      />

      <View style={styles.btnGrid}>
        {effectiveState === 'CONNECTED' ? (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={handleRefresh}
              style={[styles.secondaryPill, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
            >
              <MaterialSymbol name="sync" size={17} color={colors.primary} />
              <Text numberOfLines={1} style={[styles.btnText, { color: colors.foreground }]}>
                {t('connect.refreshStatus')}
              </Text>
            </Pressable>
            <Pressable
              testID="connect-signout-btn"
              accessibilityRole="button"
              disabled={signoutMutation.isPending}
              onPress={handleSignout}
              style={[
                styles.primaryPill,
                { backgroundColor: colors.destructiveContainer, borderRadius: radius.pill },
              ]}
            >
              <MaterialSymbol name="close" size={17} color={colors.destructive} />
              <Text numberOfLines={1} style={[styles.btnText, { color: colors.destructive }]}>
                {signoutMutation.isPending ? t('connect.signingOut') : t('connect.signout')}
              </Text>
            </Pressable>
          </>
        ) : showActiveQr && validLoginUrl ? (
          <>
            <Pressable
              testID="connect-copy-link-btn"
              accessibilityRole="button"
              onPress={() => void handleCopy(validLoginUrl)}
              style={[styles.secondaryPill, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
            >
              <MaterialSymbol name="content_copy" size={17} color={colors.primary} />
              <Text numberOfLines={1} style={[styles.btnText, { color: colors.foreground }]}>
                {t('connect.copyLoginLink')}
              </Text>
            </Pressable>
            <Pressable
              testID="connect-open-binance-btn"
              accessibilityRole="button"
              onPress={() => void openExternalUrl(validLoginUrl)}
              style={[
                styles.primaryPill,
                { backgroundColor: colors.primaryContainer, borderRadius: radius.pill },
                webGlow('0 0 18px rgba(183, 109, 255, 0.44)'),
              ]}
            >
              <MaterialSymbol name="open_in_new" size={17} color={colors.onPrimaryContainer} />
              <Text numberOfLines={1} style={[styles.btnText, { color: colors.onPrimaryContainer }]}>
                {t('connect.openBinanceApp')}
              </Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            testID="connect-generate-btn"
            accessibilityRole="button"
            disabled={signinMutation.isPending}
            onPress={handleGenerateQr}
            style={[
              styles.primaryPill,
              { backgroundColor: colors.primaryContainer, borderRadius: radius.pill },
              webGlow('0 0 18px rgba(183, 109, 255, 0.44)'),
            ]}
          >
            <MaterialSymbol name="qr_code_scanner" size={18} color={colors.onPrimaryContainer} />
            <Text numberOfLines={1} style={[styles.btnText, { color: colors.onPrimaryContainer }]}>
              {signinMutation.isPending
                ? t('connect.generatingQr')
                : effectiveState === 'EXPIRED' || effectiveState === 'FAILED'
                  ? t('connect.regenerateQr')
                  : t('connect.generateQr')}
            </Text>
          </Pressable>
        )}
      </View>

      {effectiveState === 'CONNECTED' ? (
        <ConnectedAddressesCard
          addresses={data?.addresses}
          onCopied={(ok) => showToast(ok ? t('shell.copied') : t('shell.copyFailed'))}
        />
      ) : (
        <View
          style={[
            styles.stepsCard,
            { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg, padding: spacing.md },
          ]}
        >
          <Text style={[styles.stepsTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('connect.stepsTitle')}
          </Text>
          <Text style={[styles.stepLine, { color: colors.mutedForeground }]}>{t('connect.step1')}</Text>
          <Text style={[styles.stepLine, { color: colors.mutedForeground }]}>{t('connect.step2')}</Text>
          <Text style={[styles.stepLine, { color: colors.mutedForeground }]}>{t('connect.step3')}</Text>
        </View>
      )}
    </View>
  );
}
