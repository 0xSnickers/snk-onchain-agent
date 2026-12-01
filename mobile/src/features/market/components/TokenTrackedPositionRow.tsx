import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { TrackedTokenPosition } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime, shortAddress, tokenUsd } from '@/utils/format';
import {
  formatCompactQty,
  formatPnlPercent,
  formatPositionUsd,
  signedCompactUsd,
} from './tokenPositionsHelpers';
import { tokenPositionsStyles as styles } from './tokenPositionsStyles';

export function TokenTrackedPositionRow({
  item,
  symbol,
}: {
  item: TrackedTokenPosition;
  symbol: string;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  const displayName =
    item.label?.trim() ||
    (item.twitterUsername ? `@${item.twitterUsername}` : null) ||
    shortAddress(item.address);
  const subText = item.twitterUsername
    ? `@${item.twitterUsername} · ${shortAddress(item.address)}`
    : shortAddress(item.address);
  const isHolding = item.status === 'HOLDING';

  const pnlColor = (val: number | null) => {
    if (val === null || !Number.isFinite(val)) return colors.mutedForeground;
    return val >= 0 ? colors.emerald : colors.destructive;
  };

  return (
    <Pressable
      testID={`token-position-row-${item.walletId}`}
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/watch', params: { walletId: item.walletId } })}
      style={[
        styles.rowCard,
        {
          backgroundColor: colors.surfaceContainer,
          borderColor: isHolding ? colors.hairlinePrimary : colors.hairline,
          borderRadius: radius.md,
        },
      ]}
    >
      <View style={styles.rowTop}>
        <View style={styles.walletInfo}>
          <TokenAvatar
            imageUrl={item.avatarUrl}
            symbol={displayName}
            size={30}
            testID={`token-position-avatar-${item.walletId}`}
          />
          <View style={styles.walletTextCol}>
            <View style={styles.walletNameRow}>
              <Text numberOfLines={1} style={[styles.walletName, { color: colors.foreground }]}>
                {displayName}
              </Text>
              {item.balanceSource === 'LEDGER_ESTIMATE' ? (
                <View
                  style={[
                    styles.estBadge,
                    { backgroundColor: colors.surfaceHigh, borderRadius: radius.sm },
                  ]}
                >
                  <Text style={[styles.estBadgeText, { color: colors.outline }]}>
                    {t('tokenDetail.positions.ledgerEstimate')}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              style={[styles.walletSub, { color: colors.outline, fontFamily: fonts.mono }]}
            >
              {subText}
              {item.lastTradeAt ? ` · ${formatRelativeTime(item.lastTradeAt)}` : ''}
            </Text>
          </View>
        </View>

        <View style={styles.statusRight}>
          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: isHolding ? colors.primarySoft : colors.surfaceHigh,
                borderColor: isHolding ? colors.hairlinePrimary : colors.hairline,
                borderRadius: radius.pill,
              },
            ]}
          >
            <Text
              style={[
                styles.statusText,
                { color: isHolding ? colors.primary : colors.mutedForeground },
              ]}
            >
              {t(
                isHolding
                  ? 'tokenDetail.positions.statusHolding'
                  : 'tokenDetail.positions.statusClosed',
              )}
            </Text>
          </View>
          <MaterialSymbol name="chevron_right" size={14} color={colors.outline} />
        </View>
      </View>

      <View style={styles.metricsGrid}>
        <View style={styles.metricCol}>
          <Text style={[styles.metricLabel, { color: colors.outline }]}>
            {t('tokenDetail.positions.holdingCol')}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.metricPrimary,
              tabularNumStyle,
              { color: colors.foreground, fontFamily: fonts.mono },
            ]}
          >
            {formatPositionUsd(item.holdingUsd)}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.metricSecondary,
              tabularNumStyle,
              { color: colors.mutedForeground, fontFamily: fonts.mono },
            ]}
          >
            {formatCompactQty(item.holdingTokens)} {symbol}
          </Text>
        </View>

        <View style={styles.metricCol}>
          <Text style={[styles.metricLabel, { color: colors.outline }]}>
            {t('tokenDetail.positions.pnlCol')}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.metricPrimary,
              tabularNumStyle,
              { color: pnlColor(item.pnlUsd), fontFamily: fonts.mono },
            ]}
          >
            {signedCompactUsd(item.pnlUsd)}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.metricSecondary,
              tabularNumStyle,
              { color: pnlColor(item.pnlPercent), fontFamily: fonts.mono },
            ]}
          >
            {formatPnlPercent(item.pnlPercent)}
          </Text>
        </View>

        <View style={[styles.metricCol, styles.metricColRight]}>
          <Text style={[styles.metricLabel, { color: colors.outline }]}>
            {item.avgBuyPriceUsd !== null
              ? t('tokenDetail.positions.avgPrice', {
                  price: tokenUsd(item.avgBuyPriceUsd),
                })
              : t('tokenDetail.positions.flowCol')}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.metricSecondary,
              tabularNumStyle,
              { color: colors.emerald, fontFamily: fonts.mono },
            ]}
          >
            {t('tokenDetail.positions.buyLabel', {
              usd: formatPositionUsd(item.totalBuyUsd),
              count: item.buyCount,
            })}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.metricSecondary,
              tabularNumStyle,
              { color: colors.destructive, fontFamily: fonts.mono },
            ]}
          >
            {t('tokenDetail.positions.sellLabel', {
              usd: formatPositionUsd(item.totalSellUsd),
              count: item.sellCount,
            })}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
