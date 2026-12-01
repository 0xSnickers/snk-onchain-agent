import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { WatchRadarBuyer } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { shortAddress, usd } from '@/utils/format';
import { openExternalUrl } from '@/utils/platform';
import { formatActivityAge, sanitizeActivityImageUrl } from '../utils/watchActivity';
import { watchRadarStyles as styles } from './watchRadarStyles';

export function formatRadarQuoteSummary(amountUi: string | null, symbol: string | null): string | null {
  if (!amountUi || !symbol) return null;
  const num = Number(amountUi);
  if (!Number.isFinite(num) || num <= 0) return null;
  const formatted =
    num < 1 ? num.toFixed(4).replace(/\.?0+$/, '') : num.toFixed(2).replace(/\.?0+$/, '');
  return `${formatted} ${symbol}`;
}

export function WatchRadarBuyerRow({
  signalId,
  buyer,
  isLast,
  onNotify,
}: {
  signalId: string;
  buyer: WatchRadarBuyer;
  isLast: boolean;
  onNotify: (message: string) => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts } = useAppTheme();

  const name =
    buyer.label?.trim() ||
    (buyer.twitterUsername ? `@${buyer.twitterUsername}` : null) ||
    shortAddress(buyer.address);
  const usdNum = buyer.totalUsd ? Number(buyer.totalUsd) : NaN;
  const primaryVal =
    Number.isFinite(usdNum) && usdNum > 0
      ? usd(buyer.totalUsd)
      : formatRadarQuoteSummary(buyer.totalQuoteAmountUi, buyer.quoteTokenSymbol) ?? '—';

  return (
    <View
      testID={`watch-radar-buyer-${signalId}-${buyer.walletId}`}
      style={[
        styles.buyerRow,
        isLast ? styles.buyerRowLast : undefined,
        { borderBottomColor: colors.hairline },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/watch', params: { walletId: buyer.walletId } })}
        style={styles.buyerLeft}
      >
        <TokenAvatar
          imageUrl={sanitizeActivityImageUrl(buyer.avatarUrl)}
          symbol={name}
          fallbackText={name.slice(0, 2).toUpperCase()}
          size={20}
          initialsLength={2}
          fontFamily="mono"
        />
        <Text
          numberOfLines={1}
          style={[styles.buyerName, { color: colors.foreground, fontFamily: fonts.heading }]}
        >
          {name}
        </Text>
        {buyer.buyCount > 1 ? (
          <View style={[styles.buyerCountTag, { backgroundColor: colors.emeraldContainer, borderRadius: 4 }]}>
            <Text style={[styles.buyerCountText, { color: colors.emerald, fontFamily: fonts.mono }]}>
              {t('watch.radar.card.buyCountTag', { count: buyer.buyCount })}
            </Text>
          </View>
        ) : null}
      </Pressable>

      <View style={styles.buyerRight}>
        <View style={styles.buyerValCol}>
          <Text
            numberOfLines={1}
            style={[styles.buyerUsd, tabularNumStyle, { color: colors.emerald, fontFamily: fonts.mono }]}
          >
            {primaryVal}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.buyerAge, tabularNumStyle, { color: colors.outline, fontFamily: fonts.mono }]}
          >
            {formatActivityAge(buyer.lastBuyAt, t)}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('watch.radar.actions.explorer')}
          onPress={async () => {
            const ok = await openExternalUrl(buyer.explorerUrl);
            if (!ok) onNotify(t('watch.toast.explorerFailed'));
          }}
          style={[
            styles.buyerTxBtn,
            { backgroundColor: colors.surfaceHigh, borderColor: colors.hairline, borderRadius: 5 },
          ]}
        >
          <MaterialSymbol name="open_in_new" size={11} color={colors.mutedForeground} />
        </Pressable>
      </View>
    </View>
  );
}
