import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { WalletAddress } from '@snk/contracts';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { EmptyPanel } from '@/components/ui/StateBanner';
import { useAppTheme } from '@/theme/useAppTheme';
import { shortAddress } from '@/utils/format';
import { copyText } from '@/utils/platform';
import { chainBadgeForId } from '../utils/bawConnect';

export function ConnectedAddressesCard({
  addresses,
  onCopied,
}: {
  addresses?: WalletAddress[];
  onCopied: (ok: boolean) => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const list = addresses ?? [];

  return (
    <View style={styles.section} testID="connect-addresses-list">
      <View style={styles.headerRow}>
        <Text style={[styles.sectionTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
          {t('connect.addressesTitle', { count: list.length })}
        </Text>
      </View>

      {list.length === 0 ? (
        <EmptyPanel message={t('connect.addressesEmpty')} />
      ) : (
        <View style={styles.stack}>
          {list.map((item) => {
            const chain = chainBadgeForId(item.binanceChainId);
            return (
              <View
                key={`${item.binanceChainId}-${item.address}`}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surfaceLow,
                    borderColor: colors.hairlinePrimary,
                    borderRadius: radius.lg,
                    padding: spacing.md,
                  },
                ]}
              >
                <View style={styles.cardTop}>
                  <View style={styles.chainMeta}>
                    {chain ? (
                      <ChainIcon chain={chain} size={18} rounded />
                    ) : (
                      <MaterialSymbol name="account_balance_wallet" size={18} color={colors.primary} />
                    )}
                    <Text style={[styles.chainName, { color: colors.foreground, fontFamily: fonts.heading }]}>
                      {item.chainName}
                    </Text>
                    <View style={[styles.chainTag, { backgroundColor: colors.surfaceHigh, borderRadius: radius.sm }]}>
                      <Text style={[styles.chainTagText, { color: colors.outline, fontFamily: fonts.mono }]}>
                        {item.binanceChainId}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t('connect.copyAddress')} ${item.chainName}`}
                    onPress={async () => {
                      const ok = await copyText(item.address);
                      onCopied(ok);
                    }}
                    style={[styles.copyBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
                  >
                    <MaterialSymbol name="content_copy" size={13} color={colors.primary} />
                    <Text style={[styles.copyText, { color: colors.primary }]}>{t('connect.copyAddress')}</Text>
                  </Pressable>
                </View>

                <Text style={[styles.shortAddr, { color: colors.primary, fontFamily: fonts.mono }]}>
                  {shortAddress(item.address)}
                </Text>
                <Text selectable style={[styles.fullAddr, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                  {item.address}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  stack: { gap: 10 },
  card: { borderWidth: 1, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chainMeta: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  chainName: { fontSize: 13.5, fontWeight: '700' },
  chainTag: { paddingHorizontal: 6, paddingVertical: 2 },
  chainTagText: { fontSize: 10, fontWeight: '600' },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5 },
  copyText: { fontSize: 11, fontWeight: '600' },
  shortAddr: { fontSize: 13, fontWeight: '700' },
  fullAddr: { fontSize: 11, lineHeight: 16 },
});
