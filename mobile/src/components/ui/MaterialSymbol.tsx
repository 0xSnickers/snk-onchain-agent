import { Platform, StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { useAppTheme } from '@/theme/useAppTheme';

const FALLBACK_GLYPHS: Record<string, string> = {
  account_balance_wallet: '◈',
  local_fire_department: '✦',
  receipt_long: '≡',
  security: '⛨',
  bolt: '⚡',
  flash_on: '⚡',
  arrow_outward: '↗',
  south_west: '↙',
  swap_horiz: '⇄',
  auto_fix_high: '✧',
  verified_user: '✓',
  verified: '✓',
  check_circle: '✓',
  visibility: '◉',
  visibility_off: '◌',
  trending_up: '↗',
  chevron_left: '‹',
  chevron_right: '›',
  calendar_today: '◷',
  arrow_back: '←',
  arrow_downward: '↓',
  arrow_upward: '↑',
  close: '✕',
  content_copy: '⧉',
  copy_all: '⧉',
  content_paste: '📋',
  share: '⤴',
  search: '⌕',
  tune: '⚙',
  smart_toy: '◈',
  radar: '◎',
  add: '+',
  open_in_new: '↗',
  qr_code_scanner: '⊞',
  sync: '↻',
  file_download: '⬇',
  shield: '⛨',
  warning: '⚠',
  error: '!',
  notifications: '🔔',
  person: '●',
  expand_more: '⌄',
  unfold_more: '⇅',
  auto_mode: '◎',
  auto_awesome: '✦',
  alternate_email: '@',
  fingerprint: '◉',
  lock: '🔒',
  local_gas_station: '⛽',
  monetization_on: '$',
  request_quote: '▤',
  public: '◎',
  timer: '⏱',
  speed: '⚡',
  filter_alt: '⏚',
  psychology: '◈',
  military_tech: '★',
  payments: '◈',
  gpp_bad: '✕',
  gpp_maybe: '!',
  sync_saved_locally: '✓',
  swap_calls: '⇄',
  admin_panel_settings: '⛨',
  terminal: '>_',
  done_all: '✓',
  arrow_forward: '→',
  hub: '◎',
  token: '◈',
  pause: '❚❚',
  play_arrow: '▶',
  refresh: '↻',
  show_chart: '↗',
  sensors: '◎',
  notifications_active: '🔔',
};

export interface MaterialSymbolProps {
  name: string;
  size?: number;
  color?: string;
  filled?: boolean;
  style?: StyleProp<TextStyle>;
}

/**
 * H5 使用 Google Material Symbols Outlined 字体还原 Stitch 设计稿图标；
 * 原生与单测环境回退到清晰几何符号，无需额外原生字体包。
 */
export function MaterialSymbol({
  name,
  size = 18,
  color,
  filled = false,
  style,
}: MaterialSymbolProps) {
  const { colors } = useAppTheme();
  const tint = color ?? colors.foreground;

  if (Platform.OS === 'web') {
    const ligatures = { fontFeatureSettings: "'liga'", textTransform: 'none', whiteSpace: 'nowrap' } as unknown as TextStyle;
    const fillStyle = filled
      ? ({ fontVariationSettings: "'FILL' 1, 'wght' 500" } as unknown as TextStyle)
      : ({ fontVariationSettings: "'FILL' 0, 'wght' 400" } as unknown as TextStyle);
    return (
      <Text
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[
          styles.webIcon,
          ligatures,
          fillStyle,
          {
            fontFamily: 'Material Symbols Outlined',
            fontSize: size,
            lineHeight: size + 2,
            color: tint,
          },
          style,
        ]}
      >
        {name}
      </Text>
    );
  }

  return (
    <Text
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[{ fontSize: Math.max(12, size - 2), color: tint, fontWeight: '700' }, style]}
    >
      {FALLBACK_GLYPHS[name] ?? '•'}
    </Text>
  );
}

const styles = StyleSheet.create({
  webIcon: {
    fontWeight: '400',
    userSelect: 'none',
    flexShrink: 0,
    letterSpacing: 0,
  },
});
