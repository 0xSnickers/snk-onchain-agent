import { Platform, useColorScheme } from 'react-native';
import { themes } from '@/core/theme/theme';
import {
  darkColors,
  fontFamily,
  fontSize,
  lightColors,
  radius,
  spacing,
  type ColorTokens,
} from '@/core/theme/tokens';
import { usePreferencesStore } from '@/stores/preferencesStore';

export interface AppTheme {
  colors: ColorTokens;
  isDark: boolean;
  spacing: typeof spacing;
  radius: typeof radius;
  fontSize: typeof fontSize;
  fonts: {
    heading: string | undefined;
    body: string | undefined;
    mono: string | undefined;
  };
}

/**
 * 当前主题：Cybernetic Web3 AI Vault 语义色 + 品牌色 + 尺寸与字体 Token。
 * 业务组件只通过 useAppTheme() 读取颜色与尺寸，不硬编码色值。
 */
export function useAppTheme(): AppTheme {
  const system = useColorScheme();
  const brand = usePreferencesStore((state) => themes[state.theme]);
  const colorMode = usePreferencesStore((state) => state.colorMode);
  const isDark = colorMode === 'system' ? system !== 'light' : colorMode === 'dark';
  const base = isDark ? darkColors : lightColors;

  const fonts =
    Platform.OS === 'web'
      ? {
          heading: `${fontFamily.heading}, system-ui, sans-serif`,
          body: `${fontFamily.body}, system-ui, sans-serif`,
          mono: `${fontFamily.mono}, ui-monospace, monospace`,
        }
      : {
          heading: undefined,
          body: undefined,
          mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: undefined }),
        };

  return {
    colors: isDark
      ? {
          ...base,
          primary: brand.primary,
          primaryContainer: brand.primaryContainer,
          primaryForeground: brand.primaryForeground,
          ring: brand.primary,
          secondary: brand.secondary,
        }
      : base,
    isDark,
    spacing,
    radius,
    fontSize,
    fonts,
  };
}
