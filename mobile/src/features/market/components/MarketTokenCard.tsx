import { Pressable, Text, View } from 'react-native';
import { marketTokenStyles as styles } from './marketTokenStyles';
import { useTranslation } from 'react-i18next';
import type { MarketChain } from '@snk/contracts';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { compactUsd, safeTokenLabel, shortAddress, tokenPercent, tokenUsd } from '@/utils/format';
import { openExternalUrl } from '@/utils/platform';
import type { QuickBuyTarget } from '@/features/wallet';

export interface UnifiedTokenItem {
  key: string;
  imageUrl?: string | null;
  symbol: string;
  name: string;
  address: string;
  chain: MarketChain;
  platform: string | null;
  priceUsd: string | null;
  changePercent: number | null;
  volumeUsd: number | null;
  volumeWindow: '1h' | '24h';
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  holders: number | null;
  progress: number | null;
  badgeText: string | null;
  deployed: boolean;
  url: string;
}

export function MarketTokenCard({
  item,
  onQuickBuy,
  onOpenChart,
}: {
  item: UnifiedTokenItem;
  onQuickBuy: (target: QuickBuyTarget) => void;
  onOpenChart?: (item: UnifiedTokenItem) => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const symbol = safeTokenLabel(item.symbol);
  const name = safeTokenLabel(item.name, symbol);
  const positive = (item.changePercent ?? 0) >= 0;
  const highProgress = item.progress != null && item.progress >= 80;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceContainer,
          borderColor: highProgress ? 'rgba(221, 183, 255, 0.45)' : colors.hairline,
          borderRadius: radius.lg,
          padding: spacing.md,
        },
        webGlow('0 4px 16px rgba(0, 0, 0, 0.28)'),
      ]}
    >
      {item.badgeText ? (
        <View
          style={[
            styles.cornerRibbon,
            {
              backgroundColor: 'rgba(221, 183, 255, 0.20)',
              borderBottomColor: 'rgba(221, 183, 255, 0.32)',
              borderLeftColor: 'rgba(221, 183, 255, 0.32)',
              borderBottomLeftRadius: radius.md,
            },
          ]}
        >
          <Text style={[styles.cornerText, { color: colors.primary, fontFamily: fonts.mono }]}>
            {item.badgeText}
          </Text>
        </View>
      ) : null}

      {/* Tappable Token Body -> Opens TradingView K-line Detail */}
      <Pressable
        testID={`market-token-card-${item.key}`}
        accessibilityRole="button"
        accessibilityLabel={`${symbol} ${t('tokenDetail.openChart')}`}
        onPress={() => onOpenChart?.(item)}
        style={{ gap: 10 }}
      >
      {/* Top Token Info & Price Row */}
      <View style={styles.topRow}>
        <View style={styles.leftRow}>
          <View style={styles.avatarWrap}>
            <TokenAvatar
              imageUrl={item.imageUrl}
              symbol={symbol}
              tokenAddress={item.address}
              chain={item.chain}
              size={38}
              initialsLength={1}
              fontSize={14}
              fontFamily="heading"
              testID="market-token-avatar"
            />
            <View
              style={[
                styles.statusRing,
                { backgroundColor: colors.surfaceHighest, borderColor: colors.hairline },
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: item.deployed ? colors.emerald : colors.tertiary },
                ]}
              />
            </View>
          </View>

          <View style={styles.titleCol}>
            <View style={styles.symbolLine}>
              <Text style={[styles.symbol, { color: colors.foreground, fontFamily: fonts.heading }]}>
                {symbol}
              </Text>
              <Text numberOfLines={1} style={[styles.name, { color: colors.outline }]}>
                {name}
              </Text>
              <View
                style={[
                  styles.chainChip,
                  {
                    backgroundColor: colors.surfaceBright,
                    borderColor: colors.hairline,
                    borderRadius: radius.sm,
                  },
                ]}
              >
                <ChainIcon chain={item.chain} size={11} rounded />
                <Text style={[styles.chainChipText, { color: colors.foreground, fontFamily: fonts.mono }]}>
                  {item.chain.toUpperCase()}
                </Text>
              </View>
            </View>
            <Text numberOfLines={1} style={[styles.subMeta, { color: colors.outline, fontFamily: fonts.mono }]}>
              <Text style={{ color: highProgress ? colors.tertiary : colors.primary, fontWeight: '600' }}>
                {item.platform ?? 'DEX'}
              </Text>
              {' · '}
              {shortAddress(item.address)}
              {item.marketCapUsd != null ? ` · MCap ${compactUsd(item.marketCapUsd)}` : ''}
            </Text>
          </View>
        </View>

        <View style={[styles.priceCol, item.badgeText ? styles.priceOffset : null]}>
          <Text
            style={[
              styles.price,
              tabularNumStyle,
              { color: colors.foreground, fontFamily: fonts.mono },
            ]}
          >
            {tokenUsd(item.priceUsd)}
          </Text>
          <View
            style={[
              styles.pctPill,
              {
                backgroundColor: positive ? 'rgba(16, 185, 129, 0.16)' : colors.destructiveSoft,
                borderRadius: radius.sm,
              },
            ]}
          >
            <Text
              style={[
                styles.pctText,
                tabularNumStyle,
                { color: positive ? colors.emerald : colors.destructive, fontFamily: fonts.mono },
              ]}
            >
              {tokenPercent(item.changePercent)} ({item.volumeWindow})
            </Text>
          </View>
        </View>
      </View>

      {/* 3-Column Metrics Matrix */}
      <View
        style={[
          styles.metricsGrid,
          {
            backgroundColor: colors.surfaceLow,
            borderColor: 'rgba(77, 67, 84, 0.25)',
            borderRadius: radius.md,
          },
        ]}
      >
        <View style={styles.metricCell}>
          <Text style={[styles.metricLabel, { color: colors.outline }]}>{t('market.card.mcap')}</Text>
          <Text style={[styles.metricVal, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
            {compactUsd(item.marketCapUsd)}
          </Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={[styles.metricLabel, { color: colors.outline }]}>
            {item.volumeWindow === '1h' ? t('market.card.volume1h') : t('market.card.volume24h')}
          </Text>
          <Text style={[styles.metricVal, tabularNumStyle, { color: colors.emerald, fontFamily: fonts.mono }]}>
            {compactUsd(item.volumeUsd)}
          </Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={[styles.metricLabel, { color: colors.outline }]}>
            {item.holders != null ? t('market.card.holders') : t('market.card.liquidity')}
          </Text>
          <Text style={[styles.metricVal, tabularNumStyle, { color: colors.secondary, fontFamily: fonts.mono }]}>
            {item.holders != null ? String(item.holders) : compactUsd(item.liquidityUsd)}
          </Text>
        </View>
      </View>
      </Pressable>

      {/* Action Footer */}
      <View style={styles.footerRow}>
        <View style={styles.statusRow}>
          <MaterialSymbol
            name={item.deployed ? 'verified' : 'bolt'}
            size={13}
            color={item.deployed ? colors.emerald : colors.tertiary}
          />
          <Text
            numberOfLines={1}
            style={[styles.statusHint, { color: item.deployed ? colors.emerald : colors.tertiary }]}
          >
            {item.deployed ? t('market.card.deployedToken') : t('market.card.predictedToken')}
          </Text>
        </View>
        <View style={styles.btnGroup}>
          {item.url ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void openExternalUrl(item.url)}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: colors.surfaceHigh,
                  borderColor: colors.hairline,
                  borderRadius: radius.md,
                },
              ]}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.mutedForeground }]}>
                {t('market.card.inspectDex')}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              onQuickBuy({
                symbol,
                name,
                address: item.address,
                chain: item.chain,
                priceUsd: item.priceUsd,
                changePercent: item.changePercent,
                volumeUsd: item.volumeUsd,
                imageUrl: item.imageUrl,
              })
            }
            style={[
              styles.buyBtn,
              { backgroundColor: colors.primary, borderRadius: radius.md },
              webGlow('0 0 14px rgba(221, 183, 255, 0.40)'),
            ]}
          >
            <MaterialSymbol name="flash_on" size={14} color={colors.primaryForeground} />
            <Text style={[styles.buyBtnText, { color: colors.primaryForeground, fontFamily: fonts.heading }]}>
              {t('market.card.quickBuy')}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

