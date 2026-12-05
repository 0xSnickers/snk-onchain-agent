import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { KlineMark, KlineSource, MarketChain, MarketTokenOverview } from '@snk/contracts';
import type { DatafeedBar } from '@snk-tradingview-lib/datafeed';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { EmptyPanel } from '@/components/ui/StateBanner';
import { useWalletUiStore } from '@/features/wallet';
import { useWatchStream } from '@/features/watch/hooks/useWatchStream';
import { webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { safeTokenLabel, shortAddress } from '@/utils/format';
import { copyText, openExternalUrl } from '@/utils/platform';
import { useMarketTokenQuery } from '../hooks/useMarketData';
import { tokenSnapshotKey, useTokenSnapshotStore } from '../store/tokenSnapshotStore';
import { TV_INTERVAL_OPTIONS, type TvInterval } from '../utils/createMarketDatafeed';
import type { KlineMarksSummary } from '../utils/klineMarks';
import {
  TokenDetailHeader,
  TokenDetailMetricsCard,
  TokenDetailPriceHero,
} from './TokenDetailBlocks';
import { TokenKlineChart } from './TokenKlineChart';
import { TokenMarkSheet } from './TokenMarkSheet';
import { TokenMarkToggleBar } from './TokenMarkToggleBar';
import { tokenDetailStyles as styles } from './tokenDetailStyles';

function pickParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export function TokenDetailView() {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const params = useLocalSearchParams<{ chain?: string | string[]; address?: string | string[] }>();
  const pathname = usePathname();
  const setActiveChain = useWalletUiStore((state) => state.setActiveChain);
  const openQuickBuy = useWalletUiStore((state) => state.openQuickBuy);
  const showToast = useWalletUiStore((state) => state.showToast);

  const rawChain = pickParam(params.chain);
  const chain: MarketChain = rawChain === 'solana' ? 'solana' : 'bsc';
  const address = pickParam(params.address).trim();
  const isRouteActive =
    !pathname ||
    (chain === 'bsc'
      ? pathname.toLowerCase().endsWith(`/token/bsc/${address.toLowerCase()}`)
      : pathname.endsWith(`/token/solana/${address}`));
  // Align global activeChain once per token route entry (including before cold-start hydration completes)
  // so persisted storage cannot clobber deep links, while user-initiated top-bar switches are never reverted.
  useEffect(() => {
    if (address) {
      setActiveChain(chain);
    }
  }, [address, chain, setActiveChain]);

  // URL 只携带 chain + address；优先用列表快照，深链/刷新时由 kline/marks 的 tokenOverview 与链上解析自动补全。
  const snapshot = useTokenSnapshotStore((state) =>
    address ? state.snapshots[tokenSnapshotKey(chain, address)] : undefined,
  );
  const [overview, setOverview] = useState<MarketTokenOverview | null>(null);
  const paramSymbol = snapshot?.symbol?.trim() || overview?.symbol?.trim() || '';
  const paramName = snapshot?.name?.trim() || overview?.name?.trim() || '';
  const imageUrl = snapshot?.imageUrl || overview?.imageUrl || null;
  const platform = snapshot?.platform || overview?.platform || null;
  const paramPriceUsd = snapshot?.priceUsd || overview?.priceUsd || null;
  const changePercent = snapshot?.changePercent ?? overview?.change1hPercent ?? null;
  const volumeUsd = snapshot?.volumeUsd ?? overview?.volume1hUsd ?? null;
  const volumeWindow = snapshot?.volumeWindow === '24h' ? '24h' : '1h';
  const liquidityUsd = snapshot?.liquidityUsd ?? overview?.liquidityUsd ?? null;
  const marketCapUsd = snapshot?.marketCapUsd ?? overview?.marketCapUsd ?? null;
  const holders = snapshot?.holders ?? overview?.holders ?? null;
  const externalUrl = snapshot?.url?.trim() || overview?.url?.trim() || '';

  const [interval, setInterval] = useState<TvInterval>('1');
  const [liveBar, setLiveBar] = useState<DatafeedBar | null>(null);
  const [klineSource, setKlineSource] = useState<KlineSource>('GMGN');
  const [showKol, setShowKol] = useState(true);
  const [showMigration, setShowMigration] = useState(true);
  const [marksRefreshKey, setMarksRefreshKey] = useState(0);
  const [marksSummary, setMarksSummary] = useState<KlineMarksSummary>({
    kolCount: 0,
    hasMigration: false,
  });
  const [selectedMarks, setSelectedMarks] = useState<KlineMark[] | null>(null);

  useWatchStream({
    chain,
    enabled: isRouteActive && address.length > 0 && showKol,
    onTrade: () => setMarksRefreshKey((k) => k + 1),
  });

  const needsLookup = address.length > 0 && !paramSymbol;
  const tokenLookupQuery = useMarketTokenQuery(chain, address, needsLookup);

  const handleBack = () => {
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/market');
  };

  if (!address) {
    return (
      <View style={styles.container}>
        <EmptyPanel message={t('tokenDetail.missingAddress')} />
      </View>
    );
  }

  const symbol = safeTokenLabel(paramSymbol || tokenLookupQuery.data?.symbol, shortAddress(address));
  const name = safeTokenLabel(paramName || tokenLookupQuery.data?.name, symbol);
  const effectivePriceUsd = liveBar ? String(liveBar.close) : paramPriceUsd;

  const handleCopyAddress = async () => {
    const ok = await copyText(address);
    showToast(t(ok ? 'shell.copied' : 'shell.copyFailed'));
  };

  return (
    <View testID="token-detail-view" style={styles.container}>
      <TokenDetailHeader
        chain={chain}
        address={address}
        symbol={symbol}
        name={name}
        imageUrl={imageUrl}
        platform={platform}
        externalUrl={externalUrl}
        onBack={handleBack}
        onCopyAddress={() => void handleCopyAddress()}
        onOpenExternal={() => void openExternalUrl(externalUrl)}
      />

      <TokenDetailPriceHero
        priceUsd={effectivePriceUsd}
        changePercent={changePercent}
        volumeWindow={volumeWindow}
        source={klineSource}
      />

      <View
        testID="token-detail-intervals"
        style={[
          styles.intervalBar,
          {
            backgroundColor: colors.surfaceLowest,
            borderColor: colors.hairline,
            borderRadius: radius.md,
          },
        ]}
      >
        {TV_INTERVAL_OPTIONS.map((opt) => {
          const active = interval === opt.tv;
          return (
            <Pressable
              key={opt.tv}
              testID={`token-interval-${opt.resolution}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setInterval(opt.tv)}
              style={[
                styles.intervalBtn,
                {
                  borderRadius: radius.sm,
                  backgroundColor: active ? colors.primarySoft : 'transparent',
                  borderWidth: active ? 1 : 0,
                  borderColor: active ? colors.hairlinePrimary : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.intervalText,
                  {
                    color: active ? colors.primary : colors.mutedForeground,
                    fontFamily: fonts.mono,
                  },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <TokenMarkToggleBar
        showKol={showKol}
        showMigration={showMigration}
        kolCount={marksSummary.kolCount}
        hasMigration={marksSummary.hasMigration}
        onToggleKol={() => setShowKol((v) => !v)}
        onToggleMigration={() => setShowMigration((v) => !v)}
      />

      <TokenKlineChart
        chain={chain}
        address={address}
        symbol={symbol}
        platform={platform}
        priceUsd={paramPriceUsd}
        interval={interval}
        height={380}
        active={isRouteActive}
        showKol={showKol}
        showMigration={showMigration}
        marksRefreshKey={marksRefreshKey}
        onLatestBar={setLiveBar}
        onMarksSummary={setMarksSummary}
        onTokenOverview={setOverview}
        onSourceResolved={setKlineSource}
        onSelectMarks={setSelectedMarks}
      />

      <TokenDetailMetricsCard
        marketCapUsd={marketCapUsd}
        volumeUsd={volumeUsd}
        volumeWindow={volumeWindow}
        liquidityUsd={liquidityUsd}
        holders={holders}
      />

      <Pressable
        accessibilityRole="button"
        onPress={() => void handleCopyAddress()}
        style={[
          styles.contractStrip,
          {
            backgroundColor: colors.surfaceLow,
            borderColor: colors.hairline,
            borderRadius: radius.md,
          },
        ]}
      >
        <Text style={[styles.contractLabel, { color: colors.outline }]}>
          {t('tokenDetail.contract')}
        </Text>
        <Text
          numberOfLines={1}
          ellipsizeMode="middle"
          style={[styles.contractAddr, { color: colors.mutedForeground, fontFamily: fonts.mono }]}
        >
          {address}
        </Text>
        <MaterialSymbol name="content_copy" size={13} color={colors.primary} />
      </Pressable>

      <Pressable
        testID="token-detail-quick-buy-btn"
        accessibilityRole="button"
        onPress={() =>
          openQuickBuy({
            symbol,
            name,
            address,
            chain,
            priceUsd: effectivePriceUsd,
            changePercent,
            volumeUsd,
            imageUrl,
          })
        }
        style={[
          styles.ctaBtn,
          { backgroundColor: colors.primary, borderRadius: radius.pill },
          webGlow('0 0 18px rgba(221, 183, 255, 0.38)'),
        ]}
      >
        <MaterialSymbol name="flash_on" size={17} color={colors.primaryForeground} />
        <Text style={[styles.ctaText, { color: colors.primaryForeground, fontFamily: fonts.heading }]}>
          {t('market.card.quickBuy')} · {symbol}
        </Text>
      </Pressable>

      <TokenMarkSheet
        marks={selectedMarks}
        onClose={() => setSelectedMarks(null)}
        onNotify={showToast}
      />
    </View>
  );
}
