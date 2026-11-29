import { useRef, useState, type ComponentRef } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import type { WatchedWallet } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { shortAddress } from '@/utils/format';
import { sanitizeUntrustedText } from '../utils/watchAddress';
import { WatchWalletAvatar } from './WatchCardActions';
import { watchStyles as styles } from './watchStyles';

interface WatchKolSelectorRailProps {
  wallets: WatchedWallet[];
  selectedWalletId: string | null;
  onSelectWallet: (walletId: string) => void;
}

const SCROLL_EDGE_TOLERANCE = 4;

export function WatchKolSelectorRail({
  wallets,
  selectedWalletId,
  onSelectWallet,
}: WatchKolSelectorRailProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [scrollX, setScrollX] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);

  const maxScrollX = Math.max(0, contentWidth - viewportWidth);
  const canScrollLeft = scrollX > SCROLL_EDGE_TOLERANCE;
  const canScrollRight =
    contentWidth > 0 && viewportWidth > 0
      ? maxScrollX - scrollX > SCROLL_EDGE_TOLERANCE
      : wallets.length > 1;

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    setScrollX(Math.max(0, contentOffset.x));
    if (contentSize.width > 0) setContentWidth(contentSize.width);
    if (layoutMeasurement.width > 0) setViewportWidth(layoutMeasurement.width);
  };

  const scrollByStep = (direction: -1 | 1) => {
    const step = Math.max(156, Math.round((viewportWidth || 260) * 0.72));
    const upperBound = maxScrollX > 0 ? maxScrollX : scrollX + step;
    const nextX = Math.max(0, Math.min(upperBound, scrollX + direction * step));
    setScrollX(nextX);
    scrollRef.current?.scrollTo({ x: nextX, animated: true });
  };

  return (
    <View testID="watch-kol-rail" style={styles.kolRailRow}>
      <Pressable
        testID="watch-kol-scroll-left"
        accessibilityRole="button"
        accessibilityLabel={t('watch.sections.scrollPrev')}
        disabled={!canScrollLeft}
        hitSlop={4}
        onPress={() => scrollByStep(-1)}
        style={[
          styles.kolArrowBtn,
          {
            backgroundColor: colors.surfaceLow,
            borderColor: canScrollLeft ? colors.hairlinePrimary : colors.hairline,
            borderRadius: radius.md,
            opacity: canScrollLeft ? 1 : 0.35,
          },
        ]}
      >
        <MaterialSymbol
          name="chevron_right"
          size={16}
          color={canScrollLeft ? colors.primary : colors.outline}
          style={{ transform: [{ rotate: '180deg' }] }}
        />
      </Pressable>

      <View style={styles.kolRailWrap}>
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={handleScroll}
          onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}
          onContentSizeChange={(width) => setContentWidth(width)}
          contentContainerStyle={styles.kolRailContent}
        >
          {wallets.map((wallet, idx) => {
            const selected = wallet.id === selectedWalletId;
            const safeLabel = sanitizeUntrustedText(wallet.label);
            const title = safeLabel || shortAddress(wallet.address);
            const safeTwitter =
              typeof wallet.twitterUsername === 'string' &&
              /^[A-Za-z0-9_]{1,32}$/.test(wallet.twitterUsername)
                ? `@${wallet.twitterUsername}`
                : shortAddress(wallet.address);

            return (
              <Pressable
                key={wallet.id}
                testID={`watch-kol-tab-${wallet.id}`}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => onSelectWallet(wallet.id)}
                style={[
                  styles.kolChip,
                  {
                    backgroundColor: selected ? colors.surfaceHigh : colors.surfaceLow,
                    borderColor: selected ? colors.primary : colors.hairline,
                    borderWidth: selected ? 1.5 : 1,
                    borderRadius: radius.lg,
                  },
                  selected ? webGlow('0 0 14px rgba(221, 183, 255, 0.22)') : undefined,
                ]}
              >
                <WatchWalletAvatar
                  walletId={`rail-${wallet.id}`}
                  chain={wallet.chain}
                  avatarUrl={wallet.avatarUrl}
                  index={idx}
                  size={30}
                  highlighted={selected}
                />
                <View style={styles.kolChipTextCol}>
                  <View style={styles.kolChipTitleRow}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.kolChipName,
                        { color: selected ? colors.foreground : colors.mutedForeground },
                      ]}
                    >
                      {title}
                    </Text>
                    {selected ? (
                      <View style={[styles.kolActiveDot, { backgroundColor: colors.emerald }]} />
                    ) : null}
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.kolChipSub,
                      {
                        color: selected ? colors.primary : colors.outline,
                        fontFamily: fonts.mono,
                      },
                    ]}
                  >
                    {safeTwitter}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <Pressable
        testID="watch-kol-scroll-right"
        accessibilityRole="button"
        accessibilityLabel={t('watch.sections.scrollNext')}
        disabled={!canScrollRight}
        hitSlop={4}
        onPress={() => scrollByStep(1)}
        style={[
          styles.kolArrowBtn,
          {
            backgroundColor: colors.surfaceLow,
            borderColor: canScrollRight ? colors.hairlinePrimary : colors.hairline,
            borderRadius: radius.md,
            opacity: canScrollRight ? 1 : 0.35,
          },
        ]}
      >
        <MaterialSymbol
          name="chevron_right"
          size={16}
          color={canScrollRight ? colors.primary : colors.outline}
        />
      </Pressable>
    </View>
  );
}
