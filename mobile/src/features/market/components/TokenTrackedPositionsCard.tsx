import { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { MarketChain } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { useMarketTokenPositionsQuery } from '../hooks/useMarketData';
import {
  formatPnlPercent,
  formatPositionUsd,
  resolveLivePositions,
  signedCompactUsd,
} from './tokenPositionsHelpers';
import { tokenPositionsStyles as styles } from './tokenPositionsStyles';
import { TokenTrackedPositionRow } from './TokenTrackedPositionRow';

export { resolveLivePositions } from './tokenPositionsHelpers';

export function TokenTrackedPositionsCard({
  chain,
  address,
  symbol,
  livePriceUsd,
  refreshKey = 0,
}: {
  chain: MarketChain;
  address: string;
  symbol: string;
  livePriceUsd?: string | null;
  refreshKey?: number;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const query = useMarketTokenPositionsQuery(chain, address, address.length > 0);
  const lastRefreshKeyRef = useRef(refreshKey);

  useEffect(() => {
    if (refreshKey > 0 && refreshKey !== lastRefreshKeyRef.current) {
      lastRefreshKeyRef.current = refreshKey;
      void query.refetch();
    }
  }, [query, refreshKey]);

  const data = query.data;
  const live = useMemo(
    () => (data ? resolveLivePositions(data, livePriceUsd) : null),
    [data, livePriceUsd],
  );

  const pnlColor = (val: number | null) => {
    if (val === null || !Number.isFinite(val)) return colors.mutedForeground;
    return val >= 0 ? colors.emerald : colors.destructive;
  };

  return (
    <View
      testID="token-tracked-positions-card"
      style={[
        styles.section,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: colors.hairline,
          borderRadius: radius.lg,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <MaterialSymbol name="visibility" size={16} color={colors.primary} />
          <Text
            numberOfLines={1}
            style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}
          >
            {t('tokenDetail.positions.title')}
          </Text>
          {data && data.tradedWalletCount > 0 ? (
            <View
              style={[
                styles.countPill,
                { backgroundColor: colors.primarySoft, borderRadius: radius.pill },
              ]}
            >
              <Text style={[styles.countText, { color: colors.primary, fontFamily: fonts.mono }]}>
                {t('tokenDetail.positions.countSummary', {
                  holding: data.holdingWalletCount,
                  traded: data.tradedWalletCount,
                })}
              </Text>
            </View>
          ) : null}
        </View>
        <Pressable
          testID="token-positions-refresh-btn"
          accessibilityRole="button"
          accessibilityLabel={t('tokenDetail.positions.refresh')}
          onPress={() => void query.refetch()}
          style={[
            styles.refreshBtn,
            {
              backgroundColor: colors.surfaceContainer,
              borderColor: colors.hairline,
              borderRadius: radius.pill,
            },
          ]}
        >
          <MaterialSymbol
            name="sync"
            size={14}
            color={query.isFetching ? colors.primary : colors.mutedForeground}
          />
        </Pressable>
      </View>

      {query.isLoading && !data ? (
        <View style={styles.stateBox}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.stateText, { color: colors.mutedForeground }]}>
            {t('tokenDetail.positions.loading')}
          </Text>
        </View>
      ) : query.isError && !data ? (
        <View style={styles.stateBox}>
          <MaterialSymbol name="error" size={18} color={colors.destructive} />
          <Text style={[styles.stateText, { color: colors.destructive }]}>
            {t('tokenDetail.positions.error')}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void query.refetch()}
            style={[
              styles.actionBtn,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.hairlinePrimary,
                borderRadius: radius.pill,
              },
            ]}
          >
            <Text style={[styles.actionBtnText, { color: colors.primary }]}>
              {t('tokenDetail.retry')}
            </Text>
          </Pressable>
        </View>
      ) : !data || !live || live.items.length === 0 ? (
        <View style={styles.stateBox}>
          <Text style={[styles.stateText, { color: colors.mutedForeground }]}>
            {data && data.trackedWalletCount > 0
              ? t('tokenDetail.positions.emptyNoPositions', { count: data.trackedWalletCount })
              : t('tokenDetail.positions.emptyNoWallets')}
          </Text>
          <Pressable
            testID="token-positions-open-watch-btn"
            accessibilityRole="button"
            onPress={() => router.push('/watch')}
            style={[
              styles.actionBtn,
              {
                backgroundColor: colors.primarySoft,
                borderColor: colors.hairlinePrimary,
                borderRadius: radius.pill,
              },
            ]}
          >
            <Text style={[styles.actionBtnText, { color: colors.primary }]}>
              {t('tokenDetail.positions.manageWatch')}
            </Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View
            testID="token-positions-summary"
            style={[
              styles.summaryStrip,
              {
                backgroundColor: colors.surfaceLowest,
                borderColor: colors.hairline,
                borderRadius: radius.md,
              },
            ]}
          >
            <View style={styles.summaryCell}>
              <Text style={[styles.summaryLabel, { color: colors.outline }]}>
                {t('tokenDetail.positions.totalHolding')}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.summaryValue,
                  tabularNumStyle,
                  { color: colors.foreground, fontFamily: fonts.mono },
                ]}
              >
                {formatPositionUsd(live.totalHoldingUsd)}
              </Text>
            </View>

            <View style={styles.summaryCell}>
              <Text style={[styles.summaryLabel, { color: colors.outline }]}>
                {t('tokenDetail.positions.totalPnl')}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.summaryValue,
                  tabularNumStyle,
                  { color: pnlColor(live.totalPnlUsd), fontFamily: fonts.mono },
                ]}
              >
                {signedCompactUsd(live.totalPnlUsd)}
              </Text>
              {live.totalPnlPercent !== null ? (
                <Text
                  numberOfLines={1}
                  style={[
                    styles.summarySub,
                    tabularNumStyle,
                    { color: pnlColor(live.totalPnlPercent), fontFamily: fonts.mono },
                  ]}
                >
                  {formatPnlPercent(live.totalPnlPercent)}
                </Text>
              ) : null}
            </View>

            <View style={[styles.summaryCell, styles.metricColRight]}>
              <Text style={[styles.summaryLabel, { color: colors.outline }]}>
                {t('tokenDetail.positions.buySellTotal')}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.summarySub,
                  tabularNumStyle,
                  { color: colors.emerald, fontFamily: fonts.mono },
                ]}
              >
                {formatPositionUsd(data.totalBuyUsd)}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.summarySub,
                  tabularNumStyle,
                  { color: colors.destructive, fontFamily: fonts.mono },
                ]}
              >
                {formatPositionUsd(data.totalSellUsd)}
              </Text>
            </View>
          </View>

          <View style={styles.list}>
            {live.items.map((item) => (
              <TokenTrackedPositionRow key={item.walletId} item={item} symbol={symbol} />
            ))}
          </View>
        </>
      )}
    </View>
  );
}
