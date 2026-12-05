import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { KlineMark } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle, webGlass } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { compactUsd, shortAddress, usd } from '@/utils/format';
import { copyText, openExternalUrl } from '@/utils/platform';
import { buildKlineAvatarProxyUrl } from '../api/marketApi';

export function TokenMarkSheet({
  marks,
  onClose,
  onNotify,
}: {
  marks: KlineMark[] | null;
  onClose: () => void;
  onNotify: (msg: string) => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  if (!marks || marks.length === 0) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }, webGlass(8)]}>
        <Pressable accessibilityRole="button" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View
          testID="token-mark-sheet"
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surfaceLow,
              borderColor: colors.hairlinePrimary,
              borderTopLeftRadius: radius.xxl,
              borderTopRightRadius: radius.xxl,
            },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
              {marks[0]?.kind === 'MIGRATED'
                ? t('tokenDetail.marks.migrationTitle')
                : t('tokenDetail.marks.kolTitle', { count: marks.length })}
            </Text>
            <Pressable
              testID="token-mark-sheet-close"
              accessibilityRole="button"
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
            >
              <MaterialSymbol name="close" size={16} color={colors.foreground} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.list}>
            {marks.map((mark) => {
              const timeStr = new Date(mark.time * 1000).toLocaleString();
              if (mark.kind === 'MIGRATED') {
                return (
                  <View
                    key={mark.id}
                    style={[
                      styles.card,
                      {
                        backgroundColor: colors.surfaceContainer,
                        borderColor: colors.hairlinePrimary,
                        borderRadius: radius.lg,
                      },
                    ]}
                  >
                    <View style={styles.row}>
                      <View style={[styles.mBadge, { backgroundColor: '#490080', borderColor: '#ddb7ff' }]}>
                        <Text style={[styles.mBadgeText, { fontFamily: fonts.mono }]}>M</Text>
                      </View>
                      <View style={styles.col}>
                        <Text style={[styles.name, { color: colors.foreground }]}>
                          {t('tokenDetail.marks.migratedLabel')}
                          {mark.launchpadPlatform ? ` · ${mark.launchpadPlatform}` : ''}
                        </Text>
                        <Text style={[styles.meta, { color: colors.outline, fontFamily: fonts.mono }]}>
                          {timeStr}
                        </Text>
                      </View>
                    </View>
                    {mark.migrationMarketCapUsd != null ? (
                      <Text style={[styles.meta, tabularNumStyle, { color: colors.primary, fontFamily: fonts.mono }]}>
                        MCap {compactUsd(mark.migrationMarketCapUsd)}
                      </Text>
                    ) : null}
                    {mark.migratedPool ? (
                      <Pressable
                        onPress={async () => {
                          const ok = await copyText(mark.migratedPool!);
                          onNotify(t(ok ? 'shell.copied' : 'shell.copyFailed'));
                        }}
                        style={styles.linkRow}
                      >
                        <Text style={[styles.meta, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                          Pool: {shortAddress(mark.migratedPool)}
                        </Text>
                        <MaterialSymbol name="content_copy" size={12} color={colors.primary} />
                      </Pressable>
                    ) : null}
                  </View>
                );
              }

              const isBuy = mark.kind === 'KOL_BUY';
              const avatarUri = buildKlineAvatarProxyUrl(mark.wallet?.avatarUrl);
              const name =
                mark.wallet?.label?.trim() ||
                (mark.wallet?.twitterUsername ? `@${mark.wallet.twitterUsername}` : null) ||
                (mark.wallet?.address ? shortAddress(mark.wallet.address) : 'KOL');

              return (
                <View
                  key={mark.id}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.surfaceContainer,
                      borderColor: colors.hairline,
                      borderRadius: radius.lg,
                    },
                  ]}
                >
                  <View style={styles.row}>
                    <View
                      style={[
                        styles.avatarWrap,
                        { borderColor: isBuy ? '#34d399' : '#f87171', backgroundColor: colors.surfaceHigh },
                      ]}
                    >
                      {avatarUri ? (
                        <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
                      ) : (
                        <Text style={[styles.mBadgeText, { color: colors.foreground }]}>
                          {isBuy ? 'B' : 'S'}
                        </Text>
                      )}
                    </View>
                    <View style={styles.col}>
                      <View style={styles.titleLine}>
                        <Text numberOfLines={1} style={[styles.name, { color: colors.foreground }]}>
                          {name}
                        </Text>
                        <View
                          style={[
                            styles.sidePill,
                            {
                              backgroundColor: isBuy ? colors.emeraldContainer : colors.destructiveSoft,
                              borderRadius: radius.sm,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.sideText,
                              { color: isBuy ? colors.emerald : colors.destructive, fontFamily: fonts.mono },
                            ]}
                          >
                            {isBuy ? 'Buy' : 'Sell'}
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.meta, { color: colors.outline, fontFamily: fonts.mono }]}>
                        {mark.wallet?.twitterUsername ? `@${mark.wallet.twitterUsername} · ` : ''}
                        {timeStr}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.footerRow}>
                    <Text
                      style={[
                        styles.amountVal,
                        tabularNumStyle,
                        { color: isBuy ? colors.emerald : colors.destructive, fontFamily: fonts.mono },
                      ]}
                    >
                      {mark.valueUsd ? usd(mark.valueUsd) : '—'}
                      {mark.quoteAmountUi && mark.quoteTokenSymbol
                        ? ` · ${Number(mark.quoteAmountUi).toFixed(Number(mark.quoteAmountUi) < 1 ? 4 : 2)} ${mark.quoteTokenSymbol}`
                        : ''}
                    </Text>

                    <View style={styles.actions}>
                      {mark.explorerUrl ? (
                        <Pressable
                          onPress={() => void openExternalUrl(mark.explorerUrl!)}
                          style={[styles.actionBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.sm }]}
                        >
                          <MaterialSymbol name="open_in_new" size={13} color={colors.primary} />
                        </Pressable>
                      ) : null}
                      <Pressable
                        onPress={() => {
                          onClose();
                          router.push(
                            mark.wallet?.id
                              ? { pathname: '/watch', params: { walletId: mark.wallet.id } }
                              : '/watch',
                          );
                        }}
                        style={[styles.actionBtn, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}
                      >
                        <Text style={[styles.actionText, { color: colors.primary }]}>
                          {t('tokenDetail.marks.openWatch')}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '65%', borderTopWidth: 1, padding: 16, gap: 12 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sheetTitle: { fontSize: 15, fontWeight: '700' },
  closeBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  list: { gap: 10, paddingBottom: 8 },
  card: { padding: 12, borderWidth: 1, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  col: { flex: 1, minWidth: 0, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 13.5, fontWeight: '700', flexShrink: 1 },
  meta: { fontSize: 10.5 },
  avatarWrap: {
    width: 34,
    height: 34,
    borderRadius: 999,
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: { width: '100%', height: '100%' },
  mBadge: {
    width: 32,
    height: 32,
    borderRadius: 999,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mBadgeText: { fontSize: 12, fontWeight: '700', color: '#ffffff' },
  sidePill: { paddingHorizontal: 6, paddingVertical: 1.5 },
  sideText: { fontSize: 10, fontWeight: '700' },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  amountVal: { fontSize: 12, fontWeight: '700', flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionBtn: { paddingHorizontal: 8, paddingVertical: 5, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 10.5, fontWeight: '700' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
