import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import type { MarketChain } from '@snk/contracts';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useWalletUiStore } from '@/features/wallet';
import { webGlass, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';

export interface ChainOption {
  id: MarketChain;
  label: 'Solana' | 'BSC';
}

export const SUPPORTED_CHAIN_OPTIONS: readonly ChainOption[] = [
  { id: 'solana', label: 'Solana' },
  { id: 'bsc', label: 'BSC' },
] as const;

export function formatChainLabel(chain: MarketChain): 'Solana' | 'BSC' {
  return chain === 'solana' ? 'Solana' : 'BSC';
}

interface MenuAnchor {
  top: number;
  left: number;
}

const MENU_WIDTH = 172;
const VIEWPORT_MARGIN = 12;

export interface ChainDropdownProps {
  resetKey?: string;
}

export function ChainDropdown({ resetKey }: ChainDropdownProps) {
  const { t } = useTranslation();
  const { colors, fonts, isDark, radius } = useAppTheme();
  const activeChain = useWalletUiStore((state) => state.activeChain);
  const setActiveChain = useWalletUiStore((state) => state.setActiveChain);

  const currentKey = resetKey ?? '';
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const triggerRef = useRef<ComponentRef<typeof View>>(null);

  const open = openKey === currentKey;
  const activeLabel = formatChainLabel(activeChain);

  const closeMenu = useCallback(() => {
    setOpenKey(null);
  }, []);

  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenKey(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleToggle = () => {
    if (open) {
      setOpenKey(null);
      return;
    }
    const node = triggerRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x: number, y: number, width: number, height: number) => {
        if (width > 0 && height > 0) {
          const winWidth = Dimensions.get('window').width;
          const left = Math.max(
            VIEWPORT_MARGIN,
            Math.min(winWidth - MENU_WIDTH - VIEWPORT_MARGIN, Math.round(x + width - MENU_WIDTH)),
          );
          setAnchor({ top: Math.round(y + height + 6), left });
        }
      });
    }
    setOpenKey(currentKey);
  };

  const handleSelect = (chain: MarketChain) => {
    setActiveChain(chain);
    setOpenKey(null);
  };

  return (
    <View ref={triggerRef} collapsable={false} style={styles.anchorWrap}>
      <Pressable
        testID="chain-dropdown-trigger"
        accessibilityRole="button"
        accessibilityLabel={t('shell.chainSelector', { chain: activeLabel })}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        hitSlop={6}
        onPress={handleToggle}
        style={[
          styles.triggerPill,
          {
            backgroundColor: isDark ? 'rgba(41, 41, 51, 0.88)' : colors.surfaceHigh,
            borderColor: open ? colors.primary : colors.hairlinePrimary,
            borderRadius: radius.pill,
          },
          open ? webGlow('0 0 14px rgba(221, 183, 255, 0.28)') : null,
        ]}
      >
        <View
          testID="chain-dropdown-status-dot"
          style={[
            styles.statusDot,
            { backgroundColor: colors.emerald },
            webGlow('0 0 8px rgba(52, 211, 153, 0.72)'),
          ]}
        />
        <Text
          testID="chain-dropdown-label"
          numberOfLines={1}
          style={[styles.triggerText, { color: colors.foreground, fontFamily: fonts.mono }]}
        >
          {activeLabel}
        </Text>
        <MaterialSymbol
          name="expand_more"
          size={15}
          color={open ? colors.primary : colors.outline}
          style={open ? styles.chevronOpen : undefined}
        />
      </Pressable>

      {open ? (
        <Modal visible transparent animationType="fade" onRequestClose={closeMenu}>
          <View style={styles.modalRoot}>
            <Pressable
              testID="chain-dropdown-backdrop"
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
              onPress={closeMenu}
              style={[
                styles.backdrop,
                { backgroundColor: isDark ? 'rgba(13, 13, 22, 0.30)' : 'rgba(23, 21, 36, 0.14)' },
              ]}
            />
            <View
              pointerEvents="box-none"
              style={anchor ? [StyleSheet.absoluteFill, styles.menuFrame] : styles.fallbackFrame}
            >
              <View
                testID="chain-dropdown-menu"
                style={[
                  styles.menuCard,
                  anchor ? { top: anchor.top, left: anchor.left } : styles.menuFallbackPos,
                  {
                    backgroundColor: colors.surfaceContainer,
                    borderColor: colors.hairlinePrimary,
                    borderRadius: radius.lg,
                  },
                  webGlass(
                    20,
                    '0 14px 36px rgba(0, 0, 0, 0.62), 0 0 18px rgba(183, 109, 255, 0.18)',
                  ),
                ]}
              >
                <Text
                  style={[
                    styles.menuCaption,
                    { color: colors.outline, fontFamily: fonts.mono },
                  ]}
                >
                  {t('shell.selectNetwork')}
                </Text>
                {SUPPORTED_CHAIN_OPTIONS.map((option) => {
                  const selected = activeChain === option.id;
                  return (
                    <Pressable
                      key={option.id}
                      testID={`chain-dropdown-option-${option.id}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => handleSelect(option.id)}
                      style={[
                        styles.optionRow,
                        {
                          borderRadius: radius.md,
                          backgroundColor: selected ? colors.primarySoft : 'transparent',
                          borderColor: selected ? colors.hairlinePrimary : 'transparent',
                        },
                      ]}
                    >
                      <View style={styles.optionLeft}>
                        <ChainIcon
                          chain={option.id}
                          size={18}
                          rounded
                          testID={`chain-dropdown-option-icon-${option.id}`}
                        />
                        <Text
                          testID={`chain-dropdown-option-label-${option.id}`}
                          style={[
                            styles.optionLabel,
                            {
                              color: selected ? colors.primary : colors.foreground,
                              fontFamily: fonts.mono,
                              fontWeight: selected ? '700' : '500',
                            },
                          ]}
                        >
                          {option.label}
                        </Text>
                      </View>
                      {selected ? (
                        <MaterialSymbol
                          name="check_circle"
                          size={16}
                          color={colors.emerald}
                          filled
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  anchorWrap: { flexShrink: 0 },
  triggerPill: {
    height: 30,
    paddingLeft: 10,
    paddingRight: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5.5,
  },
  statusDot: { width: 7, height: 7, borderRadius: 999, flexShrink: 0 },
  triggerText: { fontSize: 11.5, fontWeight: '600', letterSpacing: -0.1 },
  chevronOpen: { transform: [{ rotate: '180deg' }] },
  modalRoot: { flex: 1, position: 'relative', zIndex: 9999 },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 1 },
  menuFrame: { zIndex: 2 },
  fallbackFrame: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    zIndex: 2,
  },
  menuCard: {
    position: 'absolute',
    width: MENU_WIDTH,
    borderWidth: 1,
    padding: 6,
    gap: 4,
    zIndex: 3,
    elevation: 16,
  },
  menuFallbackPos: { top: 56, right: 14 },
  menuCaption: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.4,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 9,
    paddingVertical: 8.5,
    borderWidth: 1,
  },
  optionLeft: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  optionLabel: { fontSize: 12.5 },
});
