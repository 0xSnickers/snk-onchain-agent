import { createElement } from 'react';
import { Image, Platform, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import type { MarketChain } from '@snk/contracts';

export const OFFICIAL_BSC_USDT_ADDRESS = '0x55d398326f99059fF775485246999027B3197955';
export const OFFICIAL_SOLANA_USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

const BSC_USDT_LOWER = OFFICIAL_BSC_USDT_ADDRESS.toLowerCase();
const SOLANA_USDT_LOWER = OFFICIAL_SOLANA_USDT_MINT.toLowerCase();

export const USDT_ICON_ASSET = require('../../../assets/usdt-tether.png') as ImageSourcePropType;

export function isOfficialUsdtAddress(
  address?: string | null,
  chain?: MarketChain,
): boolean {
  if (typeof address !== 'string') return false;
  const normalized = address.trim().toLowerCase();
  if (!normalized) return false;
  if (chain === 'bsc') return normalized === BSC_USDT_LOWER;
  if (chain === 'solana') return normalized === SOLANA_USDT_LOWER;
  return normalized === BSC_USDT_LOWER || normalized === SOLANA_USDT_LOWER;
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

export interface UsdtIconProps {
  size?: number;
  rounded?: boolean;
  testID?: string;
}

export function UsdtIcon({
  size = 20,
  rounded = true,
  testID = 'usdt-icon',
}: UsdtIconProps) {
  const borderRadius = rounded ? size / 2 : Math.max(3, Math.round(size * 0.25));
  const webUri = Platform.OS === 'web' ? resolveWebAssetUri(USDT_ICON_ASSET) : null;

  return (
    <View
      testID={testID}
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
          'data-testid': `${testID}-img`,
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
          testID={`${testID}-img`}
          accessible={false}
          source={USDT_ICON_ASSET}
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
