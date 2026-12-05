import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ActiveWatchChain } from '@snk/contracts';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { webGlow, webGradient } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { watchSheetStyles as styles } from './watchSheetStyles';

const TARGET_CHAINS: ActiveWatchChain[] = ['solana', 'bsc'];

export function WatchSheetHeader({ onCancel }: { onCancel: () => void }) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <>
      <View style={styles.handleWrap}>
        <View style={[styles.handle, { backgroundColor: colors.outlineVariant }]} />
      </View>

      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.iconBadge,
              { backgroundColor: colors.primarySoft, borderRadius: radius.lg },
              webGlow('0 0 16px rgba(221, 183, 255, 0.28)'),
            ]}
          >
            <MaterialSymbol name="account_balance_wallet" size={20} color={colors.primary} />
          </View>
          <View style={styles.headerTextCol}>
            <Text
              numberOfLines={1}
              style={[styles.sheetTitle, { color: colors.foreground, fontFamily: fonts.heading }]}
            >
              {t('watch.form.title')}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.sheetSubtitle, { color: colors.outline, fontFamily: fonts.mono }]}
            >
              {t('watch.form.subtitle')}
            </Text>
          </View>
        </View>
        <Pressable
          testID="watch-add-close-btn"
          accessibilityRole="button"
          accessibilityLabel={t('watch.form.close')}
          onPress={onCancel}
          style={[
            styles.closeBtn,
            { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill },
          ]}
        >
          <MaterialSymbol name="close" size={18} color={colors.mutedForeground} />
        </Pressable>
      </View>
    </>
  );
}

export function WatchNetworkSegment({
  chain,
  onSelectChain,
}: {
  chain: ActiveWatchChain;
  onSelectChain: (target: ActiveWatchChain) => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View style={styles.fieldBlock}>
      <View style={styles.fieldHeader}>
        <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
          {t('watch.form.networkLabel')}
        </Text>
        <Text style={[styles.fieldHint, { color: colors.outline, fontFamily: fonts.mono }]}>
          {t('watch.form.networkHint')}
        </Text>
      </View>
      <View
        style={[
          styles.segmentWrap,
          {
            backgroundColor: colors.surfaceLowest,
            borderColor: colors.hairline,
            borderRadius: radius.lg,
          },
        ]}
      >
        {TARGET_CHAINS.map((target) => {
          const active = chain === target;
          return (
            <Pressable
              key={target}
              testID={`watch-form-chain-${target}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onSelectChain(target)}
              style={[
                styles.segmentBtn,
                {
                  borderRadius: radius.md,
                  backgroundColor: active ? colors.surfaceContainer : 'transparent',
                  borderColor: active ? colors.hairlinePrimary : 'transparent',
                },
                active ? webGlow('0 0 12px rgba(221, 183, 255, 0.22)') : null,
              ]}
            >
              <ChainIcon
                chain={target}
                size={14}
                rounded
                testID={`watch-form-chain-icon-${target}`}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.segmentLabel,
                  {
                    color: active ? colors.primary : colors.mutedForeground,
                    fontFamily: fonts.heading,
                  },
                ]}
              >
                {target === 'solana'
                  ? t('watch.form.networkSolana')
                  : t('watch.form.networkBsc')}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function WatchSheetFooter({
  isSubmitting,
  onSubmit,
}: {
  isSubmitting: boolean;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View style={styles.footerBlock}>
      <Pressable
        testID="watch-submit-btn"
        accessibilityRole="button"
        disabled={isSubmitting}
        onPress={onSubmit}
        style={[
          styles.submitBtn,
          {
            backgroundColor: colors.primary,
            borderRadius: radius.xl,
            opacity: isSubmitting ? 0.65 : 1,
          },
          webGradient('linear-gradient(90deg, #ddb7ff 0%, #c0c1ff 100%)'),
          webGlow('0 6px 24px rgba(221, 183, 255, 0.34)'),
        ]}
      >
        <MaterialSymbol name="radar" size={18} color={colors.primaryForeground} filled />
        <Text
          style={[
            styles.submitText,
            { color: colors.primaryForeground, fontFamily: fonts.heading },
          ]}
        >
          {isSubmitting ? t('watch.form.submitting') : t('watch.form.submit')}
        </Text>
      </Pressable>

      <View testID="watch-form-footnote" style={styles.footnoteRow}>
        <MaterialSymbol name="verified_user" size={13} color={colors.outline} />
        <Text style={[styles.footnoteText, { color: colors.outline, fontFamily: fonts.mono }]}>
          {t('watch.form.readOnlyFootnote')}
        </Text>
      </View>
    </View>
  );
}
