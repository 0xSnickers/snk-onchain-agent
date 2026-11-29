import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import type { EffectiveConnectState } from '../utils/bawConnect';

interface WalletConnectPromptCardProps {
  effectiveState: EffectiveConnectState;
  title?: string;
  description?: string;
  testID?: string;
  ctaTestID?: string;
  compact?: boolean;
}

export function WalletConnectPromptCard({
  effectiveState,
  title,
  description,
  testID,
  ctaTestID,
  compact = false,
}: WalletConnectPromptCardProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();

  const isFailedOrExpired = effectiveState === 'EXPIRED' || effectiveState === 'FAILED';
  const isWaiting =
    effectiveState === 'WAITING' || effectiveState === 'CREATING' || effectiveState === 'VERIFIED';

  const resolvedTitle =
    title ??
    (effectiveState === 'EXPIRED'
      ? t('connect.expiredTitle')
      : effectiveState === 'FAILED'
        ? t('connect.failedTitle')
        : isWaiting
          ? t('wallet.authorizingTitle')
          : t('wallet.unconnectedTitle'));

  const resolvedDesc =
    description ??
    (effectiveState === 'EXPIRED'
      ? t('connect.expiredHint')
      : effectiveState === 'FAILED'
        ? t('connect.failedFallback')
        : isWaiting
          ? t('wallet.authorizingBody')
          : t('wallet.unconnectedBody'));

  const ctaLabel = isFailedOrExpired
    ? t('wallet.reconnectCta')
    : isWaiting
      ? t('wallet.continueScanCta')
      : t('wallet.scanConnectCta');

  const accentColor = isFailedOrExpired ? colors.destructive : colors.primary;
  const accentBg = isFailedOrExpired ? colors.destructiveContainer : colors.primarySoft;

  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: isFailedOrExpired ? 'rgba(255, 180, 171, 0.36)' : colors.hairlinePrimary,
          borderRadius: radius.xl,
          padding: compact ? spacing.md : spacing.lg,
        },
      ]}
    >
      <View style={styles.head}>
        <View style={[styles.iconWrap, { backgroundColor: accentBg, borderRadius: radius.md }]}>
          <MaterialSymbol
            name={isFailedOrExpired ? 'warning' : 'qr_code_scanner'}
            size={18}
            color={accentColor}
          />
        </View>
        <View style={styles.headText}>
          <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {resolvedTitle}
          </Text>
          <Text style={[styles.badge, { color: accentColor, fontFamily: fonts.mono }]}>
            {effectiveState}
          </Text>
        </View>
      </View>

      <Text style={[styles.body, { color: colors.mutedForeground }]}>{resolvedDesc}</Text>

      <Pressable
        testID={ctaTestID}
        accessibilityRole="button"
        onPress={() => router.push('/connect')}
        style={[
          styles.ctaBtn,
          { backgroundColor: colors.primaryContainer, borderRadius: radius.pill },
          webGlow('0 0 14px rgba(183, 109, 255, 0.34)'),
        ]}
      >
        <MaterialSymbol name="qr_code_scanner" size={15} color={colors.onPrimaryContainer} />
        <Text style={[styles.ctaText, { color: colors.onPrimaryContainer }]}>{ctaLabel}</Text>
        <MaterialSymbol name="chevron_right" size={15} color={colors.onPrimaryContainer} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconWrap: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  headText: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '700' },
  badge: { fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  body: { fontSize: 12, lineHeight: 18 },
  ctaBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  ctaText: { fontSize: 12, fontWeight: '700' },
});
