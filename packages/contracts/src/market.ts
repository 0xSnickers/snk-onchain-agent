export type MarketChain = 'bsc' | 'solana';
export type CandleResolution = '30s' | '1m' | '5m' | '15m' | '1h' | '4h' | '1d';
export type KlineSource = 'GMGN' | 'GECKOTERMINAL';
export interface MemeToken {
  chain: MarketChain; address: string; symbol: string; name: string;
  priceUsd: string | null; changePercent: number | null; volumeUsd: number | null;
  liquidityUsd: number | null; marketCapUsd: number | null; holders: number | null;
  platform: string | null; url: string; imageUrl?: string | null;
}
export interface MemeMarket {
  source: 'GMGN'; chain: MarketChain; interval: '1h'; fetchedAt: string; tokens: MemeToken[];
}
export interface MarketCandle {
  time: number; open: number; high: number; low: number; close: number; volumeUsd: number | null;
}
export interface MarketKline {
  source: KlineSource; chain: MarketChain; address: string; resolution: CandleResolution;
  fetchedAt: string; candles: MarketCandle[]; stale?: boolean;
}

export type KlineMarkKind = 'KOL_BUY' | 'KOL_SELL' | 'MIGRATED';

export interface KlineMarkWallet {
  id: string;
  address: string;
  label: string | null;
  avatarUrl: string | null;
  twitterUsername: string | null;
}

export interface KlineMark {
  id: string;
  time: number;
  kind: KlineMarkKind;
  source: 'WATCH_LEDGER' | 'GMGN_TOKEN_INFO';
  wallet?: KlineMarkWallet;
  amountUi?: string | null;
  valueUsd?: string | null;
  quoteAmountUi?: string | null;
  quoteTokenSymbol?: string | null;
  txHash?: string | null;
  explorerUrl?: string | null;
  migratedPool?: string | null;
  launchpadPlatform?: string | null;
  migrationMarketCapUsd?: number | null;
}

export interface MarketTokenOverview {
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  platform: string | null;
  priceUsd: string | null;
  change1hPercent: number | null;
  volume1hUsd: number | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  holders: number | null;
  url: string;
}

export interface MarketKlineMarks {
  chain: MarketChain;
  address: string;
  fetchedAt: string;
  marks: KlineMark[];
  tokenOverview?: MarketTokenOverview | null;
}

export interface TrackedTokenPosition {
  walletId: string;
  address: string;
  label: string | null;
  avatarUrl: string | null;
  twitterUsername: string | null;
  status: 'HOLDING' | 'CLOSED';
  balanceSource: 'ONCHAIN_RPC' | 'LEDGER_ESTIMATE';
  holdingTokens: string;
  holdingUsd: number | null;
  buyCount: number;
  sellCount: number;
  boughtTokens: string;
  soldTokens: string;
  totalBuyUsd: number;
  totalSellUsd: number;
  avgBuyPriceUsd: number | null;
  pnlUsd: number | null;
  pnlPercent: number | null;
  lastTradeAt: string | null;
}

export interface MarketTokenPositions {
  chain: MarketChain;
  address: string;
  currentPriceUsd: number | null;
  trackedWalletCount: number;
  holdingWalletCount: number;
  tradedWalletCount: number;
  totalHoldingUsd: number | null;
  totalBuyUsd: number;
  totalSellUsd: number;
  totalPnlUsd: number | null;
  totalPnlPercent: number | null;
  fetchedAt: string;
  items: TrackedTokenPosition[];
}

export type { MarketNativePrices } from './market-native-prices';
export type { MarketToken, MarketQuote, MarketQuoteRequest, MarketUnsignedRoute, MarketSwapRequest, MarketSwapResult } from './market-swap';
