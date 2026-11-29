export type { Login, WalletStatus, WalletAddress } from "./wallet";
export interface Balance { symbol: string; address: string; binanceChainId: string; balance: string; price: string; value: string }
export type { HolderConfidence, HoldingAsset, WalletHoldings } from "./wallet";
export interface WalletOverview {
  addresses: { binanceChainId: string; chainName: string; address: string }[];
  balances: Balance[]; chains: { binanceChainId: string; name: string }[]; sessionExpireTime: string | number | null;
}
export interface MarketPair {
  chainId: string; dex: string; pairAddress: string; symbol: string; name: string; tokenAddress: string;
  imageUrl?: string | null; quote: string; priceUsd: string | null; volume24h: number | null; liquidityUsd: number | null; change24h: number | null; url: string;
}
export interface MarketResult { source: string; fetchedAt: string; query: string; chain: string; pairs: MarketPair[] }
export interface Kol {
  id: string; handle: string; displayName?: string | null; avatarUrl?: string | null;
  category?: import('./kol').KolCategory; source?: import('./kol').KolSource;
  lastSyncedAt?: string | null; syncError?: string | null; note: string;
  profileUrl?: string | null; projects?: string[]; summary?: string; sharedAt?: string | null;
  createdAt: string;
}
export interface KolResult { accounts: Kol[]; x: { configured: boolean; state: string } }

export type * from './agent-run';
export type * from './market';

export type * from './kol';
export type * from './launch';
export type * from './sniper';
export * from './delegation';

export type * from "./watch";
