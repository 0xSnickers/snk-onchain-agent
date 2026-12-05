import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { HoldingAsset, MarketChain } from '@snk/contracts';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { adaptiveDecimal, safeTokenLabel, shortAddress, usd } from '@/utils/format';
import { walletAssetStyles as styles } from './walletAssetStyles';

function resolveAssetAccent(symbol: string, colors: ReturnType<typeof useAppTheme>['colors']) {
  const upper = symbol.toUpperCase();
  if (upper === 'BNB' || upper === 'WBNB') {
    return { bg: 'rgba(245, 158, 11, 0.16)', fg: colors.amber, badgeBg: 'rgba(245, 158, 11, 0.16)', glyph: 'BNB' };
  }
  if (upper === 'USDT' || upper === 'USDC' || upper === 'BUSD') {
    return { bg: colors.emeraldContainer, fg: colors.emerald, badgeBg: colors.surfaceHigh, glyph: '₮' };
  }
  if (upper === 'SOL') {
    return { bg: colors.primarySoft, fg: colors.primary, badgeBg: colors.primarySoft, glyph: 'SOL' };
  }
  return { bg: colors.secondarySoft, fg: colors.secondary, badgeBg: colors.surfaceHigh, glyph: upper.slice(0, 3) };
}

interface WalletHoldingAssetRowProps {
  asset: HoldingAsset;
  activeChain: MarketChain;
  holdingsSource: string | undefined;
  holdingsChainId: string | undefined;
  balanceHidden: boolean;
}

export function WalletHoldingAssetRow({
  asset,
  activeChain,
  holdingsSource,
  holdingsChainId,
  balanceHidden,
}: WalletHoldingAssetRowProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const label = safeTokenLabel(asset.symbol, asset.kind);
  const accent = resolveAssetAccent(label, colors);
  const nativeChain =
    asset.kind === 'NATIVE'
      ? label.toUpperCase() === 'SOL' || holdingsChainId === 'CT_501'
        ? 'solana'
        : 'bsc'
      : null;

  return (
    <View
      style={[
        styles.assetRow,
        {
          backgroundColor: colors.surfaceLow,
          borderRadius: radius.lg,
          paddingHorizontal: spacing.md,
          paddingVertical: 11,
        },
      ]}
    >
      <View style={styles.assetMain}>
        <View style={styles.assetLeft}>
          <TokenAvatar
            testID="holding-asset-avatar"
            imageUrl={asset.imageUrl}
            symbol={label}
            tokenAddress={asset.contractAddress}
            chain={activeChain}
            nativeChain={nativeChain}
            size={36}
            fontSize={11.5}
            fontFamily="mono"
            fallbackText={accent.glyph}
            fallbackBg={accent.bg}
            fallbackColor={accent.fg}
          />
          <View style={styles.assetTextCol}>
            <View style={styles.assetNameRow}>
              <Text numberOfLines={1} style={[styles.assetSymbol, { color: colors.foreground }]}>
                {label}
              </Text>
              <View
                style={[
                  styles.kindTag,
                  { backgroundColor: accent.badgeBg, borderRadius: radius.sm },
                ]}
              >
                {nativeChain ? <ChainIcon chain={nativeChain} size={11} rounded /> : null}
                <Text style={[styles.kindTagText, { color: accent.fg, fontFamily: fonts.mono }]}>
                  {asset.kind === 'NATIVE'
                    ? nativeChain === 'solana'
                      ? 'SOL'
                      : 'BSC'
                    : asset.kind}
                </Text>
              </View>
            </View>
            <Text numberOfLines={1} style={[styles.assetSub, { color: colors.outline, fontFamily: fonts.mono }]}>
              {safeTokenLabel(asset.name, label)}
            </Text>
          </View>
        </View>

        <View style={styles.assetRight}>
          <Text style={[styles.assetUsd, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}>
            {balanceHidden
              ? '••••'
              : asset.valueUsd != null
                ? usd(asset.valueUsd)
                : t('wallet.noUsdQuote')}
          </Text>
          <Text style={[styles.assetQty, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
            {balanceHidden ? '••••' : `${adaptiveDecimal(asset.balance)} ${label}`}
          </Text>
        </View>
      </View>

      <View style={[styles.assetFooter, { borderTopColor: colors.hairlinePrimary }]}>
        <View style={styles.footerLeftRow}>
          {!asset.contractAddress ? <ChainIcon chain={nativeChain ?? 'bsc'} size={12} rounded /> : null}
          <Text numberOfLines={1} style={[styles.footerLeft, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
            {asset.contractAddress
              ? `CA ${shortAddress(asset.contractAddress)}`
              : nativeChain === 'solana'
                ? 'Solana Native'
                : 'BSC Native'}
            {asset.holders != null ? ` · ${t('wallet.holdersCount', { count: asset.holders })}` : ''}
          </Text>
        </View>
        <Text style={[styles.footerRight, { color: colors.outline, fontFamily: fonts.mono }]}>
          {holdingsSource ?? 'BSC_RPC'}
        </Text>
      </View>
    </View>
  );
}
