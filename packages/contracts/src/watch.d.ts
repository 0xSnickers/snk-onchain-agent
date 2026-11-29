/** ethereum/base are reserved; P0 API accepts only bsc and solana. */
export type WatchChain = "bsc" | "solana" | "ethereum" | "base";
export type ActiveWatchChain = Extract<WatchChain, "bsc" | "solana">;
export interface WatchedWallet {
  id: string;
  chain: WatchChain;
  address: string;
  addressNormalized: string;
  label: string | null;
  note: string | null;
  avatarUrl?: string | null;
  twitterUsername?: string | null;
  twitterName?: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface WatchedWalletList {
  chain: ActiveWatchChain;
  items: WatchedWallet[];
  limit: 100;
}
export interface CreateWatchedWallet {
  chain: ActiveWatchChain;
  address: string;
  label?: string | null;
  note?: string | null;
}
export interface UpdateWatchedWallet {
  label?: string | null;
  note?: string | null;
}
export interface DeleteWatchedWallet {
  id: string;
  deleted: true;
}

export type WatchActivityDirection = "BUY" | "SELL" | "TRANSFER" | "UNKNOWN";
export type WatchActivityFilter = "ALL" | "BUY" | "SELL" | "TRADE";
export interface WatchedWalletEvent {
  id: string;
  walletId: string;
  wallet: {
    id: string;
    address: string;
    label: string | null;
    avatarUrl?: string | null;
    twitterUsername?: string | null;
    twitterName?: string | null;
  };
  chain: ActiveWatchChain;
  txHash: string;
  /** EVM log index or Solana owner/mint net-change / instruction identity. */
  logIndex: string;
  blockTime: string;
  direction: WatchActivityDirection;
  tokenAddress: string;
  tokenSymbol: string | null;
  tokenName: string | null;
  imageUrl: string | null;
  /** Signed wallet change; positive incoming, negative outgoing. */
  amountRaw: string | null;
  amountUi: string | null;
  valueUsd: string | null;
  /** Shared instruction identity within this txHash; null when ambiguous. */
  tradeId: string | null;
  /** Proven swap execution amount, distinct from amountUi wallet net change. */
  tradeAmountUi: string | null;
  quoteTokenAddress: string | null;
  quoteTokenSymbol: string | null;
  /** Positive counter-asset total, denominated in quoteTokenAddress, not USD. */
  quoteAmountUi: string | null;
  /** quoteAmountUi / tradeAmountUi, truncated to 36 decimal places. */
  priceQuote: string | null;
  metadataSource: string | null;
  metadataFetchedAt: string | null;
  metadataErrorCode: string | null;
  counterparty: string | null;
  /** RPC-only evidence: *_TOKEN_BALANCE_DELTA / *_TRANSFER remain TRANSFER;
   * verified SOLANA_RPC_PUMPSWAP_SWAP / SOLANA_RPC_PUMPFUN_BONDING_SWAP /
   * SOLANA_RPC_JUPITER_ROUTE_SWAP / SOLANA_RPC_DEX_SWAP /
   * BSC_RPC_PANCAKE_V2_SWAP / BSC_RPC_DEX_SWAP
   * may be BUY/SELL. Direction is not a performance metric.
   */
  source: string;
  fetchedAt: string;
  explorerUrl: string;
}
export interface WatchActivityList {
  chain: ActiveWatchChain;
  walletId: string | null;
  direction: WatchActivityFilter;
  date?: string | null;
  dayWindow?: {
    date: string;
    timeZone: "Asia/Shanghai";
    fromTime: string;
    toTime: string;
    /** All selected wallets finished their current finalized RPC snapshot. */
    complete: boolean;
  };
  items: WatchedWalletEvent[];
  nextCursor: string | null;
  limit: 20;
  /** EMPTY means successful collection + no matching events in this page's bounded coverage. */
  state: "NO_WALLETS" | "COLLECTING" | "EMPTY" | "READY";
  /** Non-fatal warning when returning cached history during a transient upstream rate limit. */
  warningCode?: string | null;
  source: "CHAIN_RPC";
  fetchedAt: string | null;
  collection: {
    walletId: string;
    lastAttemptAt: string | null;
    lastSuccessAt: string | null;
    nextRunAt: string | null;
    catchingUp: boolean;
    complete?: boolean;
    /** Finalized index/block watermark, capped at the exclusive day end. */
    coveredThrough?: string | null;
  }[];
  coverage:
    | "SOLANA_LATEST_10_THEN_INCREMENTAL"
    | "BSC_RECENT_100_BLOCKS_THEN_INCREMENTAL_ERC20"
    | "SOLANA_DAY_ADDRESS_SIGNATURES"
    | "BSC_DAY_ERC20_LOGS";
}

export interface WatchStreamUpdate {
  chain: ActiveWatchChain;
  walletId: string;
  date: string;
  insertedCount: number;
  tradeCount: number;
  latestTrade: {
    direction: "BUY" | "SELL";
    tokenSymbol: string | null;
    valueUsd: string | null;
    quoteAmountUi: string | null;
    quoteTokenSymbol: string | null;
  } | null;
  emittedAt: string;
}

export interface WatchRadarBuyer {
  walletId: string;
  address: string;
  label: string | null;
  avatarUrl: string | null;
  twitterUsername: string | null;
  twitterName: string | null;
  buyCount: number;
  totalUsd: string | null;
  totalQuoteAmountUi: string | null;
  quoteTokenSymbol: string | null;
  amountUi: string | null;
  lastBuyAt: string;
  txHash: string;
  explorerUrl: string;
}

export interface WatchRadarSignal {
  id: string;
  chain: ActiveWatchChain;
  tokenAddress: string;
  tokenSymbol: string | null;
  tokenName: string | null;
  imageUrl: string | null;
  buyerCount: number;
  buyTxCount: number;
  totalBuyUsd: string | null;
  totalQuoteAmountUi: string | null;
  quoteTokenSymbol: string | null;
  firstBuyAt: string;
  lastBuyAt: string;
  latestFetchedAt: string;
  spanSeconds: number;
  buyers: WatchRadarBuyer[];
}

export interface WatchRadarSignalList {
  chain: ActiveWatchChain;
  windowMinutes: number;
  minWallets: number;
  trackedWalletCount: number;
  state: "NO_WALLETS" | "EMPTY" | "READY";
  fetchedAt: string;
  items: WatchRadarSignal[];
}
