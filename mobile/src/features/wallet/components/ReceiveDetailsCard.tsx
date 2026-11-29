import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { MarketChain } from '@snk/contracts';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { webGradient } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';

export function ReceiveDetailsCard({ activeChain = 'bsc' }: { activeChain?: MarketChain }) {
  const { t } = useTranslation();
  const { colors, radius, fonts } = useAppTheme();
  const networkText = activeChain === 'solana' ? 'Solana · CT_501' : 'BNB Chain · 56';
  return <View style={styles.stack}>
    <View style={styles.row}>
      {(['autoEarn', 'kyt'] as const).map((key) => <View key={key}
        style={[styles.policy, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg }]}>
        <MaterialSymbol name={key === 'autoEarn' ? 'done_all' : 'verified_user'} size={16} color={colors.primary} />
        <View style={styles.flex}>
          <Text style={[styles.title, { color: colors.foreground }]}>{t(`receive.${key}Title`)}</Text>
          <Text style={[styles.sub, { color: colors.outline }]}>{t(`receive.${key}Desc`)}</Text>
        </View>
      </View>)}
    </View>
    <Pressable accessibilityRole="button" onPress={() => router.push('/connect')}
      style={[styles.banner, { backgroundColor: colors.surfaceHigh, borderColor: colors.hairline, borderRadius: radius.lg },
        webGradient(`linear-gradient(90deg, ${colors.surfaceHigh}, ${colors.surfaceBright}, ${colors.surfaceHigh})`)]}>
      <View style={[styles.icon, { backgroundColor: colors.tertiary, borderRadius: radius.md }]}>
        <MaterialSymbol name="qr_code_scanner" size={16} color={colors.onTertiary} />
      </View>
      <Text style={[styles.title, styles.flex, { color: colors.foreground }]}>{t('receive.delegatedNoteTitle')}</Text>
      <MaterialSymbol name="chevron_right" size={17} color={colors.mutedForeground} />
    </Pressable>
    <View style={[styles.card, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg }]}>
      <View style={styles.row}>
        <MaterialSymbol name="local_gas_station" size={16} color={colors.tertiary} />
        <Text style={[styles.title, { color: colors.foreground }]}>{t('receive.networkTitle')}</Text>
      </View>
      <View style={styles.row}>
        {(['network', 'gas'] as const).map((key) => <View key={key}
          style={[styles.meta, { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline, borderRadius: radius.md }]}>
          <Text style={[styles.sub, { color: colors.outline }]}>{t(`receive.${key}Label`)}</Text>
          <View style={styles.valueRow}>
            {key === 'network' ? <ChainIcon chain={activeChain} size={13} rounded /> : null}
            <Text style={[styles.value, { color: key === 'gas' ? colors.tertiary : colors.foreground, fontFamily: fonts.mono }]}>
              {key === 'network' ? networkText : t('receive.unquoted')}
            </Text>
          </View>
        </View>)}
      </View>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>{t('receive.delegatedNoteBody')}</Text>
    </View>
    <View style={[styles.card, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg }]}>
      <View style={styles.row}>
        <MaterialSymbol name="tune" size={16} color={colors.primary} />
        <Text style={[styles.title, { color: colors.foreground }]}>{t('receive.policyTitle')}</Text>
      </View>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>{t('receive.policyBody')}</Text>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  stack: { gap: 10 }, row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  flex: { flex: 1 }, policy: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, padding: 11, borderWidth: 1 },
  title: { fontSize: 11.5, fontWeight: '600' }, sub: { fontSize: 10, marginTop: 2 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11, minHeight: 48, borderWidth: 1 },
  icon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1, padding: 11, gap: 9 }, meta: { flex: 1, padding: 9, gap: 3, borderWidth: 1 },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  value: { fontSize: 11, fontWeight: '600' }, note: { fontSize: 11, lineHeight: 17 },
});
