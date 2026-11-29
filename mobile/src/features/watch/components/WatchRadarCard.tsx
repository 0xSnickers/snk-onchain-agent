import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { WatchRadarSignal } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { useWalletUiStore } from '@/features/wallet';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { shortAddress, usd } from '@/utils/format';
import { copyText } from '@/utils/platform';
import { formatActivityAge, sanitizeActivityImageUrl } from '../utils/watchActivity';
import { formatRadarQuoteSummary, WatchRadarBuyerRow } from './WatchRadarBuyerRow';
import { watchRadarStyles as styles } from './watchRadarStyles';

export interface WatchRadarCardProps {
  signal: WatchRadarSignal;
  isNew?: boolean;
  onNotify: (message: string) => void;
}

function formatSpanLabel(spanSeconds: number, t: TFunction): string {
  if (spanSeconds < 5) return t('watch.radar.card.instant');
  if (spanSeconds < 60) return t('watch.radar.card.spanSeconds', { count: spanSeconds });
  if (spanSeconds < 3600) {
    return t('watch.radar.card.spanMinutes', { count: Math.max(1, Math.round(spanSeconds / 60)) });
  }
  return t('watch.radar.card.spanHours', { count: Math.max(1, Math.round(spanSeconds / 3600)) });
}

export function WatchRadarCard({ signal, isNew = false, onNotify }: WatchRadarCardProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const openQuickBuy = useWalletUiStore((state) => state.openQuickBuy);

  const isStrong = signal.buyerCount >= 3;
  const accent = isStrong ? colors.primary : colors.emerald;
  const accentBg = isStrong ? colors.primarySoft : colors.emeraldContainer;
  const accentBorder = isStrong ? colors.hairlinePrimary : 'rgba(52, 211, 153, 0.42)';

  const symbol = signal.tokenSymbol?.trim() || shortAddress(signal.tokenAddress);
  const tokenImageUrl = sanitizeActivityImageUrl(signal.imageUrl);
  const totalUsdNum = signal.totalBuyUsd ? Number(signal.totalBuyUsd) : NaN;
  const totalUsdText = Number.isFinite(totalUsdNum) && totalUsdNum > 0 ? usd(signal.totalBuyUsd) : null;
  const totalQuoteText = formatRadarQuoteSummary(signal.totalQuoteAmountUi, signal.quoteTokenSymbol);
  const ageText = formatActivityAge(signal.lastBuyAt, t);
  const spanText = formatSpanLabel(signal.spanSeconds, t);
  const chainKey = signal.chain === 'solana' ? 'solana' : 'bsc';
  const visibleBuyers = signal.buyers.slice(0, 4);

  const openTokenChart = () => {
    router.push({
      pathname: '/token/[chain]/[address]',
      params: { chain: chainKey, address: signal.tokenAddress },
    });
  };

  const handleQuickBuy = () => {
    openQuickBuy({
      symbol,
      name: signal.tokenName?.trim() || symbol,
      address: signal.tokenAddress,
      chain: chainKey,
      priceUsd: null,
      changePercent: null,
      volumeUsd: null,
      imageUrl: tokenImageUrl,
    });
  };

  return (
    <View
      testID={`watch-radar-card-${signal.id}`}
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: isNew || isStrong ? colors.hairlinePrimary : colors.hairline,
          borderLeftColor: accent,
          borderRadius: radius.lg,
        },
        isNew || isStrong ? webGlow('0 0 16px rgba(52, 211, 153, 0.16)') : null,
      ]}
    >
      <View style={styles.cardTopRow}>
        <Pressable
          testID={`watch-radar-token-${signal.id}`}
          accessibilityRole="button"
          onPress={openTokenChart}
          style={styles.tokenTrigger}
        >
          <TokenAvatar
            testID={`watch-radar-avatar-${signal.id}`}
            imageUrl={tokenImageUrl}
            symbol={symbol}
            tokenAddress={signal.tokenAddress}
            chain={chainKey}
            fallbackText={symbol.slice(0, 2).toUpperCase()}
            size={30}
            initialsLength={2}
            fontFamily="mono"
          />
          <View style={styles.tokenTitleCol}>
            <View style={styles.tokenNameLine}>
              <Text
                numberOfLines={1}
                style={[styles.tokenSymbol, { color: colors.foreground, fontFamily: fonts.mono }]}
              >
                {symbol}
              </Text>
              <View
                testID={`watch-radar-buyers-badge-${signal.id}`}
                style={[
                  styles.buyersBadge,
                  { backgroundColor: accentBg, borderColor: accentBorder, borderRadius: radius.pill },
                ]}
              >
                <Text style={[styles.buyersBadgeText, { color: accent, fontFamily: fonts.mono }]}>
                  {t('watch.radar.card.buyersBadge', { count: signal.buyerCount })}
                </Text>
              </View>
            </View>
            <Text
              numberOfLines={1}
              style={[styles.spanMeta, { color: colors.outline, fontFamily: fonts.mono }]}
            >
              {spanText} · {t('watch.radar.card.txCount', { count: signal.buyTxCount })}
            </Text>
          </View>
        </Pressable>

        <View style={styles.cardTimeGroup}>
          <View style={styles.timeTopLine}>
            {isNew ? (
              <View
                testID={`watch-radar-new-${signal.id}`}
                style={[styles.newBadge, { backgroundColor: colors.primarySoft, borderRadius: 4 }]}
              >
                <Text style={[styles.newBadgeText, { color: colors.primary, fontFamily: fonts.mono }]}>
                  {t('watch.radar.newTag')}
                </Text>
              </View>
            ) : null}
            <Text
              numberOfLines={1}
              style={[styles.ageText, tabularNumStyle, { color: colors.outline, fontFamily: fonts.mono }]}
            >
              {ageText}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={[styles.totalUsd, tabularNumStyle, { color: accent, fontFamily: fonts.mono }]}
          >
            {totalUsdText ?? totalQuoteText ?? '—'}
          </Text>
          {totalUsdText && totalQuoteText ? (
            <Text
              numberOfLines={1}
              style={[styles.quoteText, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}
            >
              {totalQuoteText}
            </Text>
          ) : null}
        </View>
      </View>

      <View
        style={[
          styles.buyersBox,
          { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline, borderRadius: radius.md },
        ]}
      >
        {visibleBuyers.map((buyer, idx) => (
          <WatchRadarBuyerRow
            key={buyer.walletId}
            signalId={signal.id}
            buyer={buyer}
            isLast={idx === visibleBuyers.length - 1}
            onNotify={onNotify}
          />
        ))}
      </View>

      <View style={styles.cardFooterRow}>
        <Pressable
          testID={`watch-radar-copy-${signal.id}`}
          accessibilityRole="button"
          onPress={async () => {
            const ok = await copyText(signal.tokenAddress);
            onNotify(ok ? t('watch.toast.tokenCopied') : t('watch.toast.copyFailed'));
          }}
          style={[
            styles.caChip,
            { backgroundColor: colors.surfaceHigh, borderColor: colors.hairline, borderRadius: radius.sm },
          ]}
        >
          <MaterialSymbol name="content_copy" size={11} color={colors.outline} />
          <Text style={[styles.caText, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
            {shortAddress(signal.tokenAddress)}
          </Text>
        </Pressable>

        <View style={styles.actionGroup}>
          <Pressable
            testID={`watch-radar-chart-${signal.id}`}
            accessibilityRole="button"
            onPress={openTokenChart}
            style={[
              styles.actionChip,
              { backgroundColor: colors.surfaceHigh, borderColor: colors.hairline, borderRadius: radius.sm },
            ]}
          >
            <MaterialSymbol name="trending_up" size={12} color={colors.secondary} />
            <Text style={[styles.actionChipText, { color: colors.secondary }]}>
              {t('watch.radar.actions.kline')}
            </Text>
          </Pressable>

          <Pressable
            testID={`watch-radar-swap-${signal.id}`}
            accessibilityRole="button"
            onPress={handleQuickBuy}
            style={[
              styles.actionChip,
              { backgroundColor: colors.primarySoft, borderColor: colors.hairlinePrimary, borderRadius: radius.sm },
            ]}
          >
            <MaterialSymbol name="bolt" size={12} color={colors.primary} filled />
            <Text style={[styles.actionChipText, { color: colors.primary }]}>
              {t('watch.radar.actions.quickBuy')}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
