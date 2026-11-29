import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { sendTokenStyles as styles } from './sendTokenStyles';

const RATIOS = [0.25, 0.5, 0.75, 1] as const;

interface SendAmountCardProps {
  amount: string;
  symbol: string;
  bnbPrice: number | null;
  estFiat: string;
  balanceNum: number;
  activeRatio: number | null;
  onChangeAmount: (value: string) => void;
  onSelectRatio: (ratio: number) => void;
}

export function SendAmountCard({
  amount,
  symbol,
  bnbPrice,
  estFiat,
  balanceNum,
  activeRatio,
  onChangeAmount,
  onSelectRatio,
}: SendAmountCardProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg }]}>
      <View style={styles.headerRow}>
        <Text style={[styles.labelCaps, { color: colors.mutedForeground }]}>{t('send.amountLabel')}</Text>
        <Text style={[styles.chainLabel, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
          {bnbPrice && symbol === 'BNB' ? `1 BNB ≈ $${bnbPrice.toFixed(2)}` : '—'}
        </Text>
      </View>
      <View style={[styles.amountBox, { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline, borderRadius: radius.md }]}>
        <View style={styles.amountInputLine}>
          <TextInput
            accessibilityLabel={t('send.amountLabel')}
            value={amount}
            onChangeText={(val) => {
              onChangeAmount(val);
            }}
            placeholder="0.00"
            placeholderTextColor={colors.outline}
            keyboardType="decimal-pad"
            style={[styles.bigAmountInput, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.heading }]}
          />
          <Text style={[styles.unitLabel, { color: colors.primary, fontFamily: fonts.heading }]}>{symbol}</Text>
        </View>
        <Text style={[styles.fiatSub, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
          ≈ {estFiat} USD
        </Text>
      </View>
      <View style={styles.ratioRow}>
        {RATIOS.map((ratio) => {
          const active = activeRatio === ratio;
          return (
            <Pressable
              key={ratio}
              onPress={() => onSelectRatio(ratio)}
              style={[
                styles.ratioBtn,
                { backgroundColor: active ? colors.primarySoft : colors.surfaceContainer, borderColor: active ? colors.hairlinePrimary : colors.hairline, borderRadius: radius.sm },
              ]}
            >
              <Text style={[styles.ratioText, { color: active ? colors.primary : colors.mutedForeground, fontFamily: fonts.mono }]}>
                {Math.round(ratio * 100)}%
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
