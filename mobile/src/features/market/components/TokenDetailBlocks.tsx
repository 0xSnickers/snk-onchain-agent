import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { KlineSource, MarketChain } from '@snk/contracts';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { compactUsd, tokenPercent, tokenUsd } from '@/utils/format';
import { tokenDetailStyles as styles } from './tokenDetailStyles';

export function TokenDetailHeader({
  chain,
  address,
  symbol,
  name,
  imageUrl,
  platform,
  externalUrl,
  onBack,
  onCopyAddress,
  onOpenExternal,
}: {
  chain: MarketChain;
  address?: string | null;
  symbol: string;
  name: string;
  imageUrl: string | null;
  platform: string | null;
  externalUrl: string;
  onBack: () => void;
  onCopyAddress: () => void;
  onOpenExternal: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View style={styles.topBar}>
      <View style={styles.topLeft}>
        <Pressable
          testID="token-detail-back-btn"
          accessibilityRole="button"
          accessibilityLabel={t('market.title')}
          onPress={onBack}
          style={[
            styles.backBtn,
            {
              backgroundColor: colors.surfaceHigh,
              borderColor: colors.hairline,
              borderRadius: radius.md,
            },
          ]}
        >
          <MaterialSymbol name="arrow_back" size={18} color={colors.foreground} />
        </Pressable>

        <TokenAvatar
          imageUrl={imageUrl}
          symbol={symbol}
          tokenAddress={address}
          chain={chain}
          size={36}
          initialsLength={1}
          fontSize={14}
          fontFamily="heading"
          testID="token-detail-avatar"
        />

        <View style={styles.titleCol}>
          <View style={styles.symbolRow}>
            <Text
              numberOfLines={1}
              style={[styles.symbolText, { color: colors.foreground, fontFamily: fonts.heading }]}
            >
              {symbol}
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
              <ChainIcon chain={chain} size={11} rounded />
              <Text style={[styles.chainChipText, { color: colors.foreground, fontFamily: fonts.mono }]}>
                {chain === 'solana' ? 'SOL' : 'BSC'}
              </Text>
            </View>
          </View>
          <Text numberOfLines={1} style={[styles.subMeta, { color: colors.outline, fontFamily: fonts.mono }]}>
            {name}
            {platform ? ` · ${platform}` : ''}
          </Text>
        </View>
      </View>

      <View style={styles.topActions}>
        <Pressable
          testID="token-detail-copy-btn"
          accessibilityRole="button"
          accessibilityLabel={t('tokenDetail.copyAddress')}
          onPress={onCopyAddress}
          style={[
            styles.iconBtn,
            {
              backgroundColor: colors.primarySoft,
              borderColor: colors.hairlinePrimary,
              borderRadius: radius.md,
            },
          ]}
        >
          <MaterialSymbol name="content_copy" size={14} color={colors.primary} />
        </Pressable>
        {externalUrl ? (
          <Pressable
            testID="token-detail-external-btn"
            accessibilityRole="button"
            accessibilityLabel={t('tokenDetail.openExternal')}
            onPress={onOpenExternal}
            style={[
              styles.iconBtn,
              {
                backgroundColor: colors.surfaceHigh,
                borderColor: colors.hairline,
                borderRadius: radius.md,
              },
            ]}
          >
            <MaterialSymbol name="open_in_new" size={14} color={colors.secondary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function TokenDetailPriceHero({
  priceUsd,
  changePercent,
  volumeWindow,
  source = 'GMGN',
}: {
  priceUsd: string | null;
  changePercent: number | null;
  volumeWindow: '1h' | '24h';
  source?: KlineSource;
}) {
  const { colors, fonts, radius } = useAppTheme();
  const positive = (changePercent ?? 0) >= 0;
  const sourceLabel = source === 'GECKOTERMINAL' ? 'GeckoTerminal · USD' : 'GMGN · USD';

  return (
    <View
      style={[
        styles.priceHero,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.hairline,
          borderRadius: radius.lg,
        },
      ]}
    >
      <View style={styles.priceGroup}>
        <Text
          testID="token-detail-price"
          style={[styles.priceVal, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}
        >
          {tokenUsd(priceUsd)}
        </Text>
        {changePercent != null ? (
          <View
            style={[
              styles.changePill,
              {
                backgroundColor: positive ? 'rgba(16, 185, 129, 0.16)' : colors.destructiveSoft,
                borderRadius: radius.sm,
              },
            ]}
          >
            <Text
              style={[
                styles.changeText,
                tabularNumStyle,
                { color: positive ? colors.emerald : colors.destructive, fontFamily: fonts.mono },
              ]}
            >
              {tokenPercent(changePercent)} ({volumeWindow})
            </Text>
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.sourcePill,
          {
            backgroundColor: colors.surfaceHigh,
            borderColor: colors.hairline,
            borderRadius: radius.pill,
          },
        ]}
      >
        <View style={[styles.sourceDot, { backgroundColor: colors.emerald }]} />
        <Text
          testID="token-detail-source"
          style={[styles.sourceText, { color: colors.mutedForeground, fontFamily: fonts.mono }]}
        >
          {sourceLabel}
        </Text>
      </View>
    </View>
  );
}

export function TokenDetailMetricsCard({
  marketCapUsd,
  volumeUsd,
  volumeWindow,
  liquidityUsd,
  holders,
}: {
  marketCapUsd: number | null;
  volumeUsd: number | null;
  volumeWindow: '1h' | '24h';
  liquidityUsd: number | null;
  holders: number | null;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View
      style={[
        styles.metricsCard,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.hairline,
          borderRadius: radius.lg,
        },
      ]}
    >
      <View style={styles.metricCell}>
        <Text style={[styles.metricLabel, { color: colors.outline }]}>{t('market.card.mcap')}</Text>
        <Text style={[styles.metricVal, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
          {compactUsd(marketCapUsd)}
        </Text>
      </View>
      <View style={styles.metricCell}>
        <Text style={[styles.metricLabel, { color: colors.outline }]}>
          {volumeWindow === '1h' ? t('market.card.volume1h') : t('market.card.volume24h')}
        </Text>
        <Text style={[styles.metricVal, tabularNumStyle, { color: colors.emerald, fontFamily: fonts.mono }]}>
          {compactUsd(volumeUsd)}
        </Text>
      </View>
      <View style={styles.metricCell}>
        <Text style={[styles.metricLabel, { color: colors.outline }]}>{t('market.card.liquidity')}</Text>
        <Text style={[styles.metricVal, tabularNumStyle, { color: colors.secondary, fontFamily: fonts.mono }]}>
          {compactUsd(liquidityUsd)}
        </Text>
      </View>
      <View style={styles.metricCell}>
        <Text style={[styles.metricLabel, { color: colors.outline }]}>{t('market.card.holders')}</Text>
        <Text style={[styles.metricVal, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
          {holders != null ? String(holders) : '—'}
        </Text>
      </View>
    </View>
  );
}
