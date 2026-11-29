import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';

export const GAS_TIERS = [
  { key: 'standard', sub: 'Base Preset', tag: 'Standard' },
  { key: 'turbo', sub: 'Priority Tip', tag: 'Recommended' },
  { key: 'mev', sub: 'Private Relay', tag: 'MEV Guard' },
] as const;

export const SLIPPAGES = ['0.1%', '0.5%', '1.0%'] as const;
const RECOMMENDED_SLIPPAGE: SlippageOption = '0.5%';

export type GasTierKey = (typeof GAS_TIERS)[number]['key'];
export type SlippageOption = (typeof SLIPPAGES)[number];

interface SendGasSlippageCardProps {
  gasTier: GasTierKey;
  onSelectGas: (tier: GasTierKey) => void;
  slippage: SlippageOption;
  onSelectSlippage: (val: SlippageOption) => void;
  amount: string;
  symbol: string;
  estFiat: string;
}

export function SendGasSlippageCard({
  gasTier,
  onSelectGas,
  slippage,
  onSelectSlippage,
  amount,
  symbol,
  estFiat,
}: SendGasSlippageCardProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderWidth: 1, borderRadius: radius.lg },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.inlineMeta}>
          <MaterialSymbol name="bolt" size={14} color={colors.secondary} />
          <Text style={[styles.labelCaps, { color: colors.mutedForeground }]}>{t('send.gasTitle')}</Text>
        </View>
        <View style={styles.inlineMeta}>
          <View style={[styles.dot, { backgroundColor: colors.tertiary }]} />
          <Text style={[styles.microTag, { color: colors.tertiary, fontFamily: fonts.mono }]}>
            {t('send.draftBadge')}
          </Text>
        </View>
      </View>

      <View style={styles.ratioRow}>
        {GAS_TIERS.map((tier) => {
          const active = gasTier === tier.key;
          return (
            <Pressable
              key={tier.key}
              onPress={() => onSelectGas(tier.key)}
              style={[
                styles.gasBtn,
                {
                  borderRadius: radius.md,
                  backgroundColor: active ? colors.primarySoft : colors.surfaceContainer,
                  borderColor: active ? 'rgba(221, 183, 255, 0.45)' : 'transparent',
                },
                active ? webGlow('0 0 10px rgba(221, 183, 255, 0.16)') : null,
              ]}
            >
              <Text style={[styles.gasTitle, { color: active ? colors.primary : colors.mutedForeground }]}>
                {t(`send.gasTiers.${tier.key}`)}
              </Text>
              <Text style={[styles.gasSub, { color: active ? colors.foreground : colors.outline, fontFamily: fonts.mono }]}>
                {t(`send.gasSubs.${tier.key}`)}
              </Text>
              <Text style={[styles.gasMicro, { color: active ? colors.primary : colors.outline, fontFamily: fonts.mono }]}>
                {t(`send.gasTags.${tier.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.gasDetailBox, { backgroundColor: 'rgba(31, 31, 40, 0.72)', borderRadius: radius.md }]}>
        <View style={styles.headerRow}>
          <View style={styles.inlineMeta}>
            <MaterialSymbol name="shield" size={13} color={colors.primary} />
            <Text style={[styles.gasSub, { color: colors.primary }]}>{t('send.guardBoundary')}</Text>
          </View>
          <View style={styles.inlineMeta}>
            <MaterialSymbol name="check_circle" size={12} color={colors.primary} />
            <Text style={[styles.gasSub, { color: colors.primary, fontFamily: fonts.mono }]}>{t('send.noBroadcast')}</Text>
          </View>
        </View>
      </View>

      <View style={[styles.dividerBlock, { borderTopColor: colors.hairline }]}>
        <View style={styles.inlineMeta}>
          <MaterialSymbol name="tune" size={13} color={colors.outline} />
          <Text style={[styles.labelCaps, { color: colors.mutedForeground }]}>{t('send.slippageTitle')}</Text>
        </View>
        <View style={styles.ratioRow}>
          {SLIPPAGES.map((s) => {
            const active = slippage === s;
            const isRecommended = s === RECOMMENDED_SLIPPAGE;
            return (
              <Pressable
                key={s}
                accessibilityRole="button"
                onPress={() => onSelectSlippage(s)}
                style={[
                  styles.slipBtn,
                  {
                    borderRadius: radius.sm,
                    backgroundColor: active ? colors.primarySoft : colors.surfaceContainer,
                    borderColor: active ? 'rgba(221, 183, 255, 0.45)' : colors.hairline,
                  },
                ]}
              >
                <Text style={[styles.ratioText, { color: active ? colors.primary : colors.mutedForeground, fontFamily: fonts.mono }]}>
                  {s}
                </Text>
                {isRecommended ? (
                  <View
                    testID="send-slippage-recommended-badge"
                    style={[
                      styles.recBadge,
                      {
                        borderRadius: radius.sm,
                        backgroundColor: active ? 'rgba(221, 183, 255, 0.24)' : colors.surfaceHigh,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.recBadgeText,
                        { color: active ? colors.primary : colors.mutedForeground },
                      ]}
                    >
                      {t('send.slippageRecommended')}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.settleRow, { borderTopColor: colors.hairline }]}>
        <Text style={[styles.settleLabel, { color: colors.foreground }]}>{t('send.estReceive')}</Text>
        <View style={styles.inlineMeta}>
          <Text style={[styles.settleVal, tabularNumStyle, { color: colors.primary, fontFamily: fonts.mono }]}>
            {amount.trim() || '0'} {symbol}
          </Text>
          <Text style={[styles.gasSub, tabularNumStyle, { color: colors.outline, fontFamily: fonts.mono }]}>
            ({estFiat})
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 12, gap: 9 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  inlineMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  labelCaps: { fontSize: 10, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  dot: { width: 6, height: 6, borderRadius: 999 },
  microTag: { fontSize: 9.5, fontWeight: '600' },
  ratioRow: { flexDirection: 'row', gap: 6 },
  gasBtn: { flex: 1, paddingVertical: 8, paddingHorizontal: 5, alignItems: 'center', borderWidth: 1, gap: 2 },
  gasTitle: { fontSize: 10.5, fontWeight: '700' },
  gasSub: { fontSize: 9.5, fontWeight: '500' },
  gasMicro: { fontSize: 8.5, fontWeight: '600' },
  gasDetailBox: { paddingHorizontal: 10, paddingVertical: 7.5 },
  dividerBlock: { borderTopWidth: 1, paddingTop: 9, gap: 7 },
  slipBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6.5,
    paddingHorizontal: 4,
    borderWidth: 1,
  },
  recBadge: { paddingHorizontal: 4.5, paddingVertical: 1 },
  recBadgeText: { fontSize: 8.5, fontWeight: '700' },
  ratioText: { fontSize: 11, fontWeight: '700' },
  settleRow: { borderTopWidth: 1, paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  settleLabel: { fontSize: 13, fontWeight: '600' },
  settleVal: { fontSize: 15, fontWeight: '700' },
});
