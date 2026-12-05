import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { WatchedWalletEvent } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { copyText, openExternalUrl } from '@/utils/platform';
import {
  formatActivityAge,
  formatActivityAmountCell,
  formatActivityPriceCell,
  formatActivityTotalCell,
  resolveActivityTypeDisplay,
  resolveEventExplorerUrl,
  resolveEventTokenMeta,
  sanitizeActivityImageUrl,
  type ActivityTone,
} from '../utils/watchActivity';
import { watchActivityStyles as styles } from './watchActivityStyles';

interface WatchActivityEventRowProps {
  event: WatchedWalletEvent;
  isLast?: boolean;
  onNotify: (message: string) => void;
}

function resolveToneColors(
  tone: ActivityTone,
  colors: ReturnType<typeof useAppTheme>['colors'],
) {
  if (tone === 'buy') return { bg: colors.emeraldContainer, fg: colors.emerald };
  if (tone === 'sell') return { bg: colors.destructiveSoft, fg: colors.destructive };
  if (tone === 'txIn') return { bg: colors.secondarySoft, fg: colors.secondary };
  if (tone === 'txOut') return { bg: colors.amberContainer, fg: colors.amber };
  return { bg: colors.surfaceHigh, fg: colors.mutedForeground };
}

export function WatchActivityEventRow({
  event,
  isLast = false,
  onNotify,
}: WatchActivityEventRowProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  const tokenMeta = resolveEventTokenMeta(event);
  const safeImageUrl = sanitizeActivityImageUrl(event.imageUrl);
  const amount = formatActivityAmountCell(event, t);
  const typeDisplay = resolveActivityTypeDisplay(event, amount.sign);
  const toneColors = resolveToneColors(typeDisplay.tone, colors);
  const explorerUrl = resolveEventExplorerUrl(event);
  const explorerLabel =
    event.chain === 'solana'
      ? t('watch.activity.actions.openSolscan')
      : t('watch.activity.actions.openBscscan');
  const emptyCell = t('watch.activity.emptyCell');
  const priceText = formatActivityPriceCell(event);
  const totalCell = formatActivityTotalCell(event, emptyCell);
  const ageText = formatActivityAge(event.blockTime, t);

  return (
    <View
      testID={`watch-activity-row-${event.id}`}
      style={[
        styles.itemRow,
        isLast ? styles.tableRowLast : undefined,
        {
          backgroundColor: colors.surfaceContainer,
          borderBottomColor: colors.hairline,
          borderLeftWidth: 2.5,
          borderLeftColor: toneColors.fg,
        },
      ]}
    >
      {/* Main 2-row summary: (Type + Token ↔ Total USD) / (Amount · Price ↔ Quote · Age) */}
      <View style={styles.itemMain}>
        <View style={styles.itemPrimaryRow}>
          <View style={styles.itemTokenGroup}>
            <View
              testID={`watch-activity-type-${event.id}`}
              style={[styles.typeBadge, { backgroundColor: toneColors.bg, borderRadius: 4 }]}
            >
              <Text
                numberOfLines={1}
                style={[styles.typeBadgeText, { color: toneColors.fg, fontFamily: fonts.mono }]}
              >
                {t(`watch.activity.directions.${typeDisplay.key}`)}
              </Text>
            </View>

            <Pressable
              disabled={tokenMeta.isNative}
              onPress={() => {
                if (tokenMeta.isNative) return;
                router.push({
                  pathname: '/token/[chain]/[address]',
                  params: {
                    chain: event.chain === 'solana' ? 'solana' : 'bsc',
                    address: event.tokenAddress,
                  },
                });
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1, minWidth: 0 }}
            >
              <TokenAvatar
                testID={`watch-activity-avatar-${event.id}`}
                imageUrl={safeImageUrl}
                symbol={tokenMeta.avatarSymbol}
                tokenAddress={tokenMeta.isNative ? null : event.tokenAddress}
                chain={event.chain === 'solana' ? 'solana' : 'bsc'}
                nativeChain={
                  tokenMeta.isNative ? (event.chain === 'solana' ? 'solana' : 'bsc') : null
                }
                fallbackText={tokenMeta.avatarFallbackText}
                size={20}
                initialsLength={2}
                fontFamily="mono"
              />

              <Text
                numberOfLines={1}
                style={[styles.tokenSymbol, { color: colors.foreground, fontFamily: fonts.mono }]}
              >
                {tokenMeta.displaySymbol}
              </Text>
            </Pressable>

            {!tokenMeta.isNative ? (
              <Pressable
                testID={`watch-activity-copy-token-${event.id}`}
                accessibilityRole="button"
                accessibilityLabel={t('watch.activity.actions.copyToken')}
                onPress={async () => {
                  const ok = await copyText(event.tokenAddress);
                  onNotify(ok ? t('watch.toast.tokenCopied') : t('watch.toast.copyFailed'));
                }}
                style={styles.copyTokenBtn}
              >
                <MaterialSymbol name="content_copy" size={11} color={colors.outline} />
              </Pressable>
            ) : null}
          </View>

          <View testID={`watch-activity-total-${event.id}`} style={styles.itemTotalWrap}>
            <Text
              numberOfLines={1}
              style={[
                styles.itemTotalText,
                tabularNumStyle,
                {
                  color: totalCell.hasValue ? toneColors.fg : colors.outline,
                  fontFamily: fonts.mono,
                },
              ]}
            >
              {totalCell.primaryText}
            </Text>
          </View>
        </View>

        <View style={styles.itemSecondaryRow}>
          <View testID={`watch-activity-amount-${event.id}`} style={styles.itemBottomLine}>
            <Text
              numberOfLines={1}
              style={[
                styles.itemAmountText,
                tabularNumStyle,
                { color: toneColors.fg, fontFamily: fonts.mono },
              ]}
            >
              {amount.primaryText}
            </Text>
            {amount.isRaw ? (
              <Text style={[styles.rawTag, { color: colors.outline, fontFamily: fonts.mono }]}>
                {t('watch.activity.rawAmountUnit')}
              </Text>
            ) : null}
            {priceText ? (
              <View testID={`watch-activity-price-${event.id}`} style={styles.itemMetaPair}>
                <Text style={[styles.itemDot, { color: colors.outline }]}>·</Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.itemSubMono,
                    tabularNumStyle,
                    { color: colors.mutedForeground, fontFamily: fonts.mono },
                  ]}
                >
                  {priceText}
                </Text>
              </View>
            ) : amount.counterpartyText ? (
              <Text
                numberOfLines={1}
                style={[
                  styles.counterpartyText,
                  { color: colors.mutedForeground, fontFamily: fonts.mono },
                ]}
              >
                {amount.counterpartyText}
              </Text>
            ) : null}
          </View>

          <View style={styles.itemMetaLine}>
            {totalCell.secondaryText ? (
              <>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.itemSubMono,
                    tabularNumStyle,
                    { color: colors.mutedForeground, fontFamily: fonts.mono },
                  ]}
                >
                  {totalCell.secondaryText}
                </Text>
                <Text style={[styles.itemDot, { color: colors.outline }]}>·</Text>
              </>
            ) : null}
            <Text
              testID={`watch-activity-age-${event.id}`}
              numberOfLines={1}
              style={[styles.itemAgeText, tabularNumStyle, { color: colors.outline }]}
            >
              {ageText}
            </Text>
          </View>
        </View>
      </View>

      {/* Far-right Action: explorer link only */}
      <View testID={`watch-activity-action-${event.id}`} style={styles.itemAction}>
        <Pressable
          testID={`watch-activity-tx-${event.id}`}
          accessibilityRole="button"
          accessibilityLabel={explorerLabel}
          onPress={async () => {
            const ok = await openExternalUrl(explorerUrl);
            if (!ok) onNotify(t('watch.toast.explorerFailed'));
          }}
          style={[
            styles.actionIconBtn,
            {
              borderRadius: radius.sm,
              backgroundColor: colors.surfaceHigh,
              borderColor: colors.hairline,
              borderWidth: 1,
            },
          ]}
        >
          <MaterialSymbol name="open_in_new" size={14} color={colors.primary} />
        </Pressable>
      </View>
    </View>
  );
}
