import { createElement, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import type { MarketChain } from '@snk/contracts';
import { ChainIcon, type ChainIconKey } from '@/components/ui/ChainIcon';
import { isOfficialUsdtAddress, UsdtIcon } from '@/components/ui/UsdtIcon';
import { tokenAvatarStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { safeTokenLabel } from '@/utils/format';

const MAX_IMAGE_URL_LENGTH = 2048;

/**
 * Only accept credential-free HTTPS URLs; reject http, data, blob, javascript, and userinfo URLs.
 */
export function sanitizeHttpsImageUrl(value?: string | null): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_URL_LENGTH) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password || !parsed.hostname) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export interface TokenAvatarProps {
  imageUrl?: string | null;
  symbol: string;
  tokenAddress?: string | null;
  chain?: MarketChain;
  nativeChain?: ChainIconKey | null;
  size?: number;
  initialsLength?: 1 | 2;
  fontSize?: number;
  fontFamily?: 'heading' | 'mono';
  fallbackText?: string;
  fallbackBg?: string;
  fallbackColor?: string;
  testID?: string;
}

export function TokenAvatar({
  imageUrl,
  symbol,
  tokenAddress,
  chain,
  nativeChain = null,
  size = 38,
  initialsLength = 1,
  fontSize,
  fontFamily = 'heading',
  fallbackText,
  fallbackBg,
  fallbackColor,
  testID = 'token-avatar',
}: TokenAvatarProps) {
  const { colors, fonts } = useAppTheme();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const label = safeTokenLabel(symbol, '?');
  const isOfficialUsdt = isOfficialUsdtAddress(tokenAddress, chain);
  const safeUrl = sanitizeHttpsImageUrl(imageUrl);
  const showImage = safeUrl != null && failedUrl !== safeUrl;
  const avatarTone = tokenAvatarStyle(label);
  const borderRadius = size / 2;
  const initials = Array.from(label).slice(0, initialsLength).join('').toUpperCase() || '?';
  const displayFallback = fallbackText ?? initials;
  const resolvedFontSize =
    fontSize ?? (initialsLength === 2 ? Math.max(9, Math.round(size * 0.32)) : Math.max(10, Math.round(size * 0.37)));

  if (isOfficialUsdt) {
    return (
      <View
        testID={testID}
        style={[
          styles.frame,
          {
            width: size,
            height: size,
            borderRadius,
            backgroundColor: colors.surfaceHigh,
          },
        ]}
      >
        <UsdtIcon size={size} rounded testID={`${testID}-official-usdt`} />
      </View>
    );
  }

  if (showImage) {
    return (
      <View
        testID={testID}
        style={[
          styles.frame,
          {
            width: size,
            height: size,
            borderRadius,
            backgroundColor: colors.surfaceHigh,
          },
        ]}
      >
        {Platform.OS === 'web' ? (
          createElement('img', {
            src: safeUrl,
            alt: '',
            width: size,
            height: size,
            loading: 'lazy',
            decoding: 'async',
            draggable: false,
            referrerPolicy: 'no-referrer',
            'data-testid': `${testID}-img`,
            onError: () => setFailedUrl(safeUrl),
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
            source={{ uri: safeUrl }}
            resizeMode="cover"
            onError={() => setFailedUrl(safeUrl)}
            style={{ width: size, height: size, borderRadius }}
          />
        )}
      </View>
    );
  }

  if (nativeChain) {
    return (
      <View
        testID={`${testID}-fallback`}
        style={[
          styles.frame,
          {
            width: size,
            height: size,
            borderRadius,
            backgroundColor: colors.surfaceHigh,
          },
        ]}
      >
        <ChainIcon
          chain={nativeChain}
          size={size}
          rounded
          testID={`${testID}-native-chain`}
        />
      </View>
    );
  }

  return (
    <View
      testID={`${testID}-fallback`}
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: fallbackBg ?? avatarTone.fallbackBg,
        },
        fallbackBg ? undefined : avatarTone.gradient,
      ]}
    >
      <Text
        style={[
          styles.fallbackText,
          {
            color: fallbackColor ?? colors.primaryForeground,
            fontFamily: fonts[fontFamily],
            fontSize: resolvedFontSize,
          },
        ]}
      >
        {displayFallback}
      </Text>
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
  fallbackText: {
    fontWeight: '700',
  },
});
