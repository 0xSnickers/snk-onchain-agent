import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type {
  ScannerChannelStatus,
  ScannerSignalItem,
  ScannerSignalState,
} from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { useTokenSnapshotStore } from '@/features/market/store/tokenSnapshotStore';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { compactUsd, formatRelativeTime, shortAddress, tokenUsd } from '@/utils/format';
import { ScannerSignalDetailsPanel } from './ScannerSignalDetailsPanel';
import { scannerStyles as styles } from './scannerStyles';

const fmtPct = (v: number | null) =>
  v === null || !Number.isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;

const fmtVel = (v: number | null, ch: string) =>
  v === null || !Number.isFinite(v)
    ? '—'
    : `${v >= 0 ? '+' : ''}${v.toFixed(2)}${ch === 'attention' ? '/m' : '%/m'}`;

export function ScannerSignalCard({
  item,
  onInspectTrajectory,
}: {
  item: ScannerSignalItem;
  onInspectTrajectory: (signalId: string) => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const openQuickBuy = useWalletUiStore((state) => state.openQuickBuy);
  const [expanded, setExpanded] = useState(false);

  const accentMap: Record<ScannerSignalState, string> = {
    ACTIVE_PLATINUM: colors.primary,
    ACTIVE_SILVER: colors.emerald,
    COOLING: colors.amber,
    INVALIDATED: colors.destructive,
    BLOCKED_GATE: colors.destructive,
    CANDIDATE: colors.mutedForeground,
    WARMING_UP: colors.mutedForeground,
  };
  const channelColors: Record<ScannerChannelStatus, string> = {
    ACCELERATING: colors.emerald,
    RISING: colors.primary,
    DECELERATING: colors.destructive,
    FLAT: colors.mutedForeground,
    MISSING: colors.mutedForeground,
  };

  const accent = accentMap[item.state];
  const displaySymbol = item.symbol || shortAddress(item.tokenAddress);
  const canQuote = item.state !== 'BLOCKED_GATE' && item.state !== 'INVALIDATED';

  return (
    <View
      testID={`scanner-card-${item.tokenAddress}`}
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.hairline,
          borderLeftColor: accent,
          borderRadius: radius.lg,
        },
      ]}
    >
      <View style={styles.cardTop}>
        <View style={styles.cardLeftGroup}>
          <TokenAvatar
            imageUrl={item.imageUrl}
            symbol={displaySymbol}
            tokenAddress={item.tokenAddress}
            chain={item.chain}
            fallbackText={displaySymbol.slice(0, 2).toUpperCase()}
            size={32}
            initialsLength={2}
            fontFamily="mono"
          />
          <View style={styles.tokenCol}>
            <View style={styles.symbolRow}>
              <Text
                numberOfLines={1}
                style={[styles.symbol, { color: colors.foreground, fontFamily: fonts.heading }]}
              >
                {displaySymbol}
              </Text>
              <View style={[styles.stageTag, { borderColor: colors.hairline, borderRadius: radius.pill }]}>
                <Text style={[styles.stageTagText, { color: colors.mutedForeground }]}>
                  {t(`scanner.filters.stage.${item.lifecycleStage}`)}
                </Text>
              </View>
            </View>
            <Text
              numberOfLines={1}
              style={[styles.subLine, { color: colors.mutedForeground, fontFamily: fonts.mono }]}
            >
              {shortAddress(item.tokenAddress)} · {t('scanner.card.snapshots', { count: item.snapshotCount })}
            </Text>
          </View>
        </View>

        <View style={styles.badgeCol}>
          <View style={[styles.stateBadge, { borderColor: accent, borderRadius: radius.pill }]}>
            <Text style={[styles.stateBadgeText, { color: accent }]}>
              {t(`scanner.states.${item.state}`)}
            </Text>
          </View>
        </View>
      </View>

      <View
        style={[
          styles.scoreStrip,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.md },
        ]}
      >
        <Text
          style={[
            styles.scoreMeta,
            tabularNumStyle,
            { color: colors.mutedForeground, fontFamily: fonts.mono },
          ]}
        >
          {t('scanner.card.score', { score: item.compositeScore })} ·{' '}
          {t('scanner.card.percentile', { pct: item.crossSectionalPercentile })} ·{' '}
          {t('scanner.card.confidence', { pct: Math.round(item.confidence * 100) })}
        </Text>
        {item.maxPositionUsd !== null ? (
          <Text style={[styles.scoreMeta, tabularNumStyle, { color: accent, fontFamily: fonts.mono }]}>
            {t('scanner.card.maxPos', { usd: item.maxPositionUsd })}
          </Text>
        ) : item.platform ? (
          <Text numberOfLines={1} style={[styles.scoreMeta, { color: colors.outline, fontFamily: fonts.mono }]}>
            {item.platform}
          </Text>
        ) : null}
      </View>

      <View style={styles.metricsGrid}>
        {[
          { label: t('scanner.card.price'), value: tokenUsd(item.priceUsd) },
          { label: t('scanner.card.liquidity'), value: compactUsd(item.liquidityUsd) },
          { label: t('scanner.card.volume1h'), value: compactUsd(item.volume1hUsd) },
          { label: t('scanner.card.antiChase'), value: fmtPct(item.antiChaseDeviationPct) },
        ].map((metric) => (
          <View
            key={metric.label}
            style={[
              styles.metricBox,
              { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.md },
            ]}
          >
            <Text style={[styles.metricLabel, { color: colors.mutedForeground }]}>{metric.label}</Text>
            <Text
              numberOfLines={1}
              style={[styles.metricValue, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}
            >
              {metric.value}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.momentumGrid}>
        {item.details.momentum.map((ch) => (
          <View
            key={ch.channel}
            style={[
              styles.channelChip,
              { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.md },
            ]}
          >
            <View style={styles.channelTop}>
              <Text style={[styles.channelTitle, { color: colors.mutedForeground }]}>
                {t(`scanner.channels.${ch.channel}`)}
              </Text>
              <Text style={[styles.channelStatus, { color: channelColors[ch.status], fontFamily: fonts.mono }]}>
                {t(`scanner.channelStatus.${ch.status}`)}
              </Text>
            </View>
            <Text
              numberOfLines={1}
              style={[styles.channelVel, tabularNumStyle, { color: colors.outline, fontFamily: fonts.mono }]}
            >
              Δ {fmtVel(ch.velocity, ch.channel)}
            </Text>
          </View>
        ))}
      </View>

      {item.shadow.triggeredAt ? (
        <Text style={[styles.subLine, tabularNumStyle, { color: colors.tertiary, fontFamily: fonts.mono }]}>
          {t('scanner.card.shadowLineWithTime', {
            time: formatRelativeTime(item.shadow.triggeredAt),
            trigger: tokenUsd(item.shadow.triggerPriceUsd),
            mfe: fmtPct(item.shadow.mfePercent),
            mae: fmtPct(item.shadow.maePercent),
          })}
        </Text>
      ) : item.snapshotCount < 2 ? (
        <Text style={[styles.subLine, { color: colors.amber }]}>
          {t('scanner.card.warmingHint', { count: item.snapshotCount })}
        </Text>
      ) : null}

      {item.shadow.invalidationReason ? (
        <Text style={[styles.subLine, { color: colors.destructive }]}>
          {t('scanner.card.invalidatedNote', { reason: item.shadow.invalidationReason })}
          {item.shadow.invalidationProtectionPct != null
            ? ` · ${t('scanner.card.invalidatedProtection', { pct: fmtPct(item.shadow.invalidationProtectionPct) })}`
            : ''}
        </Text>
      ) : null}

      <View style={styles.actionBar}>
        {canQuote ? (
          <Pressable
            testID={`scanner-quote-${item.tokenAddress}`}
            accessibilityRole="button"
            onPress={() =>
              openQuickBuy({
                symbol: displaySymbol,
                name: item.name || displaySymbol,
                address: item.tokenAddress,
                chain: item.chain,
                priceUsd: item.priceUsd !== null ? String(item.priceUsd) : null,
                changePercent: item.change1hPercent,
                volumeUsd: item.volume1hUsd,
                imageUrl: item.imageUrl,
              })
            }
            style={[styles.actionPill, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.md }]}
          >
            <MaterialSymbol name="swap_horiz" size={14} color={colors.amber} />
            <Text numberOfLines={1} style={[styles.actionPillText, { color: colors.amber }]}>
              {t('scanner.card.quotePreview')}
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          testID={`scanner-trajectory-${item.tokenAddress}`}
          accessibilityRole="button"
          onPress={() => onInspectTrajectory(item.id)}
          style={[styles.actionPill, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.md }]}
        >
          <MaterialSymbol name="visibility" size={14} color={colors.emerald} />
          <Text numberOfLines={1} style={[styles.actionPillText, { color: colors.emerald }]}>
            {t('scanner.card.trajectory')}
          </Text>
        </Pressable>

        <Pressable
          testID={`scanner-chart-${item.tokenAddress}`}
          accessibilityRole="button"
          onPress={() => {
            useTokenSnapshotStore.getState().remember({
              chain: item.chain,
              address: item.tokenAddress,
              symbol: displaySymbol,
              name: item.name || displaySymbol,
              imageUrl: item.imageUrl,
              platform: item.platform,
              priceUsd: item.priceUsd !== null ? String(item.priceUsd) : null,
              changePercent: item.change1hPercent,
              volumeUsd: item.volume1hUsd,
              volumeWindow: '1h',
              liquidityUsd: item.liquidityUsd,
              marketCapUsd: item.marketCapUsd,
              holders: item.holders,
              url: item.url,
            });
            router.push({
              pathname: '/token/[chain]/[address]',
              params: {
                chain: item.chain,
                address: item.tokenAddress,
                symbol: item.symbol,
                name: item.name,
              },
            });
          }}
          style={[styles.actionPill, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.md }]}
        >
          <MaterialSymbol name="trending_up" size={14} color={colors.tertiary} />
          <Text numberOfLines={1} style={[styles.actionPillText, { color: colors.tertiary }]}>
            {t('scanner.card.openChart')}
          </Text>
        </Pressable>
      </View>

      <Pressable
        testID={`scanner-expand-${item.tokenAddress}`}
        accessibilityRole="button"
        onPress={() => setExpanded((prev) => !prev)}
        style={[styles.expandToggle, { borderTopColor: colors.hairline }]}
      >
        <Text style={[styles.expandToggleText, { color: colors.primary }]}>
          {expanded ? t('scanner.card.collapse') : t('scanner.card.expand')}
        </Text>
        <MaterialSymbol name={expanded ? 'expand_more' : 'chevron_right'} size={16} color={colors.primary} />
      </Pressable>

      {expanded ? (
        <ScannerSignalDetailsPanel tokenAddress={item.tokenAddress} details={item.details} />
      ) : null}
    </View>
  );
}
