import { StyleSheet, Text, View } from 'react-native';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import type { QuickBuyTarget } from '@/features/wallet';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import {
  compactUsd,
  safeTokenLabel,
  shortAddress,
  tokenPercent,
  tokenUsd,
} from '@/utils/format';
import { chainDisplayName, sanitizeSwapImageUrl } from '../utils/quickBuyHelpers';

interface QuickBuyTargetStripProps {
  target: QuickBuyTarget;
  decimals?: number | null;
  symbolMissing?: boolean;
  isResolvedOnChain?: boolean;
}

export function QuickBuyTargetStrip({
  target,
  decimals = null,
  symbolMissing = false,
  isResolvedOnChain = false,
}: QuickBuyTargetStripProps) {
  const { colors, fonts, radius } = useAppTheme();
  const displaySymbol = symbolMissing
    ? shortAddress(target.address)
    : safeTokenLabel(target.symbol, shortAddress(target.address));
  const safeImageUrl = sanitizeSwapImageUrl(target.imageUrl);
  const nativeChain = target.address.trim().toLowerCase() === 'native' ? target.chain : null;
  const subline = isResolvedOnChain
    ? target.name && target.name !== displaySymbol
      ? target.name
      : shortAddress(target.address)
    : tokenUsd(target.priceUsd);

  return (
    <View
      testID="quickbuy-target-strip"
      style={[
        styles.targetStrip,
        { backgroundColor: colors.surfaceContainer, borderRadius: radius.lg, paddingHorizontal: 9, paddingVertical: 7 },
      ]}
    >
      <View style={styles.targetLeft}>
        <View style={styles.tokenRingWrap}>
          <TokenAvatar
            imageUrl={safeImageUrl}
            symbol={displaySymbol}
            tokenAddress={target.address}
            chain={target.chain}
            nativeChain={nativeChain}
            size={32}
            initialsLength={2}
            fontSize={11}
            fontFamily="mono"
            testID="quickbuy-target-avatar"
          />
          <View
            style={[
              styles.miniChain,
              { backgroundColor: colors.surfaceHighest, borderRadius: radius.pill },
            ]}
          >
            <ChainIcon chain={target.chain} size={12} rounded />
          </View>
        </View>
        <View style={styles.metaCol}>
          <View style={styles.headerTitleGroup}>
            <Text
              numberOfLines={1}
              testID="quickbuy-target-symbol"
              style={[styles.targetSymbol, { color: colors.foreground, fontFamily: fonts.heading }]}
            >
              {displaySymbol}
            </Text>
            <View
              style={[
                styles.chainBadge,
                { backgroundColor: colors.secondarySoft, borderRadius: radius.pill },
              ]}
            >
              <ChainIcon chain={target.chain} size={11} rounded />
              <Text style={[styles.chainPill, { color: colors.secondary, fontFamily: fonts.mono }]}>
                {chainDisplayName(target.chain)}
              </Text>
            </View>
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.priceText,
              tabularNumStyle,
              { color: colors.mutedForeground, fontFamily: fonts.mono },
            ]}
          >
            {subline}
          </Text>
        </View>
      </View>

      {isResolvedOnChain ? (
        <View style={styles.targetRight}>
          {decimals != null ? (
            <View
              style={[
                styles.trendPill,
                { backgroundColor: colors.primarySoft, borderRadius: radius.pill },
              ]}
            >
              <Text
                testID="quickbuy-target-decimals"
                style={[styles.pctBadge, tabularNumStyle, { color: colors.primary, fontFamily: fonts.mono }]}
              >
                {decimals} dec
              </Text>
            </View>
          ) : null}
          <Text style={[styles.volText, { color: colors.outline, fontFamily: fonts.mono }]}>
            {shortAddress(target.address)}
          </Text>
        </View>
      ) : (
        <View style={styles.targetRight}>
          <View
            style={[
              styles.trendPill,
              {
                backgroundColor:
                  (target.changePercent ?? 0) >= 0
                    ? 'rgba(16, 185, 129, 0.16)'
                    : colors.destructiveSoft,
                borderRadius: radius.pill,
              },
            ]}
          >
            {target.changePercent != null ? (
              <MaterialSymbol
                name={target.changePercent >= 0 ? 'arrow_upward' : 'arrow_downward'}
                size={12}
                color={target.changePercent >= 0 ? colors.emerald : colors.destructive}
              />
            ) : null}
            <Text
              style={[
                styles.pctBadge,
                tabularNumStyle,
                {
                  color: (target.changePercent ?? 0) >= 0 ? colors.emerald : colors.destructive,
                  fontFamily: fonts.mono,
                },
              ]}
            >
              {tokenPercent(target.changePercent)}
            </Text>
          </View>
          <Text style={[styles.volText, { color: colors.outline, fontFamily: fonts.mono }]}>
            Vol {compactUsd(target.volumeUsd)}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  targetStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  targetLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  metaCol: { flex: 1, minWidth: 0 },
  tokenRingWrap: { position: 'relative', width: 32, height: 32 },
  miniChain: { position: 'absolute', bottom: -2, right: -2, padding: 1 },
  targetSymbol: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  chainBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 5, paddingVertical: 1 },
  chainPill: { fontSize: 9, fontWeight: '700' },
  priceText: { fontSize: 10.5 },
  targetRight: { alignItems: 'flex-end', gap: 2, flexShrink: 0 },
  trendPill: { flexDirection: 'row', alignItems: 'center', gap: 2.5, paddingHorizontal: 7, paddingVertical: 1.5 },
  pctBadge: { fontSize: 10.5, fontWeight: '700' },
  volText: { fontSize: 9.5 },
});
