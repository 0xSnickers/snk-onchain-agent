import { createElement } from 'react';
import { Image, Platform, StyleSheet, View, type ImageSourcePropType } from 'react-native';

export type ChainIconKey = 'bsc' | 'solana';

const BINANCE_ICON = require('../../../assets/binance.png') as ImageSourcePropType;
const SOLANA_ICON = require('../../../assets/solana.png') as ImageSourcePropType;

export const CHAIN_ICON_ASSETS: Record<ChainIconKey, ImageSourcePropType> = {
  bsc: BINANCE_ICON,
  solana: SOLANA_ICON,
};

export function resolveChainIconKey(value?: string | null): ChainIconKey | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'bsc' || normalized === 'bnb' || normalized === '56') {
    return 'bsc';
  }
  if (normalized === 'solana' || normalized === 'sol' || normalized === 'ct_501' || normalized === '501') {
    return 'solana';
  }
  return null;
}

function resolveWebAssetUri(source: unknown): string | null {
  if (typeof source === 'string' && source.trim().length > 0) {
    return source;
  }
  if (source && typeof source === 'object') {
    const record = source as { uri?: unknown; default?: unknown };
    if (typeof record.uri === 'string' && record.uri.trim().length > 0) {
      return record.uri;
    }
    if (typeof record.default === 'string' && record.default.trim().length > 0) {
      return record.default;
    }
  }
  return null;
}

export interface ChainIconProps {
  chain: ChainIconKey;
  size?: number;
  rounded?: boolean;
  testID?: string;
}

export function ChainIcon({
  chain,
  size = 16,
  rounded = false,
  testID,
}: ChainIconProps) {
  const source = CHAIN_ICON_ASSETS[chain];
  const resolvedTestID = testID ?? `chain-icon-${chain}`;
  const borderRadius = rounded ? size / 2 : Math.max(3, Math.round(size * 0.25));
  const webUri = Platform.OS === 'web' ? resolveWebAssetUri(source) : null;

  return (
    <View
      testID={resolvedTestID}
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderRadius,
        },
      ]}
    >
      {Platform.OS === 'web' && webUri ? (
        createElement('img', {
          src: webUri,
          alt: '',
          width: size,
          height: size,
          draggable: false,
          'aria-hidden': true,
          'data-testid': `${resolvedTestID}-img`,
          style: {
            width: size,
            height: size,
            borderRadius,
            objectFit: 'cover',
            display: 'block',
          },
        })
      ) : (
        <Image
          testID={`${resolvedTestID}-img`}
          accessible={false}
          source={source}
          resizeMode="cover"
          style={{ width: size, height: size, borderRadius }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
});
