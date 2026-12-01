import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Web 增强样式辅助（渐变背景、霓虹发光阴影、毛玻璃模糊），在原生与 Jest 环境安全降级为空对象。
 */
export function webStyle(css: Record<string, string | number>): ViewStyle {
  if (Platform.OS !== 'web') return {};
  return css as unknown as ViewStyle;
}

export function webGradient(gradient: string): ViewStyle {
  return webStyle({ backgroundImage: gradient });
}

export function webGlow(boxShadow: string): ViewStyle {
  return webStyle({ boxShadow });
}

export function webGlass(blurPx: number, boxShadow?: string): ViewStyle {
  const css: Record<string, string | number> = {
    backdropFilter: `blur(${blurPx}px)`,
    WebkitBackdropFilter: `blur(${blurPx}px)`,
  };
  if (boxShadow) css.boxShadow = boxShadow;
  return webStyle(css);
}

export function webBlurOrb(blurPx: number): ViewStyle {
  return webStyle({ filter: `blur(${blurPx}px)`, pointerEvents: 'none' });
}

export const tabularNumStyle: TextStyle = {
  fontVariant: ['tabular-nums'],
};

/** 基于字符串稳定生成 Stitch 风格渐变色板（用于代币圆标）。 */
const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #f59e0b 0%, #ddb7ff 100%)',
  'linear-gradient(135deg, #9333ea 0%, #f6be16 100%)',
  'linear-gradient(135deg, #0891b2 0%, #4f46e5 100%)',
  'linear-gradient(135deg, #059669 0%, #0ea5e9 100%)',
  'linear-gradient(135deg, #b76dff 0%, #6366f1 100%)',
] as const;

const AVATAR_FALLBACK_BG = ['#d97706', '#9333ea', '#0284c7', '#059669', '#8b5cf6'] as const;

export function tokenAvatarStyle(seed: string): { gradient: ViewStyle; fallbackBg: string } {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const idx = hash % AVATAR_GRADIENTS.length;
  return {
    gradient: webGradient(AVATAR_GRADIENTS[idx]!),
    fallbackBg: AVATAR_FALLBACK_BG[idx]!,
  };
}
