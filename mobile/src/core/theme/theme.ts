import { safeStorage, storageKey } from '../utils/storage';

/**
 * 品牌主题色：默认采用 Stitch Cybernetic Web3 AI Vault 霓虹紫（violet）。
 */
export const themes = {
  violet: {
    primary: '#ddb7ff',
    primaryContainer: '#b76dff',
    primaryForeground: '#490080',
    secondary: '#c0c1ff',
  },
  blue: {
    primary: '#93c5fd',
    primaryContainer: '#3b82f6',
    primaryForeground: '#082f49',
    secondary: '#a5b4fc',
  },
  emerald: {
    primary: '#6ee7b7',
    primaryContainer: '#10b981',
    primaryForeground: '#022c22',
    secondary: '#c0c1ff',
  },
} as const;

export type AppTheme = keyof typeof themes;

export const themeNames = Object.keys(themes) as AppTheme[];

export const defaultTheme: AppTheme = 'violet';

export const colorModes = ['light', 'dark', 'system'] as const;

export type ColorMode = (typeof colorModes)[number];

export const defaultColorMode: ColorMode = 'dark';

export const THEME_STORAGE_KEY = storageKey('theme');
export const COLOR_MODE_STORAGE_KEY = storageKey('color-mode');

export function isAppTheme(value: unknown): value is AppTheme {
  return typeof value === 'string' && value in themes;
}

export function isColorMode(value: unknown): value is ColorMode {
  return typeof value === 'string' && (colorModes as readonly string[]).includes(value);
}

export function getStoredTheme(): AppTheme {
  const stored = safeStorage.get(THEME_STORAGE_KEY);
  return isAppTheme(stored) ? stored : defaultTheme;
}

export function storeTheme(theme: AppTheme): void {
  safeStorage.set(THEME_STORAGE_KEY, theme);
}

export function getStoredColorMode(): ColorMode {
  const stored = safeStorage.get(COLOR_MODE_STORAGE_KEY);
  return isColorMode(stored) ? stored : defaultColorMode;
}

export function storeColorMode(mode: ColorMode): void {
  safeStorage.set(COLOR_MODE_STORAGE_KEY, mode);
}

function prefersDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : true;
}

export function resolveColorMode(mode: ColorMode): 'light' | 'dark' {
  if (mode === 'system') return prefersDark() ? 'dark' : 'light';
  return mode;
}
