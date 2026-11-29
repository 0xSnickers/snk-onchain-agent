export type MarketSwapChain = 'bsc' | 'solana';
export interface MarketToken {
  chain: MarketSwapChain;
  address: string;
  /** SPL mints without verified on-chain metadata have no symbol. */
  symbol: string | null;
  name: string | null;
  decimals: number;
  imageUrl: string | null;
  pair: { dex: string; pairAddress: string; quoteSymbol: string; quoteAddress: string; url?: string } | null;
  sources: string[];
  fetchedAt: string;
}
export interface MarketQuoteRequest {
  chain: MarketSwapChain;
  tokenAddress: string;
  payAsset: 'BNB' | 'USDT' | 'SOL';
  amount: string;
  slippage?: '0.2' | '0.5' | '1.0';
}
export interface MarketQuote {
  chain: MarketSwapChain;
  tokenAddress: string;
  tokenSymbol: string | null;
  tokenDecimals: number;
  payAsset: MarketQuoteRequest['payAsset'];
  payAmount: string;
  outAmount: string;
  outAmountRaw: string;
  minOutAmount: string | null;
  /** Proven platform fee only; not gas/priority/tip/total execution cost. */
  feeAmount: string | null;
  feeAsset?: string | null;
  dex: 'PANCAKESWAP_V2' | 'JUPITER' | 'LIFI';
  /** Official upstream tool, e.g. fly or sushiswap; no inferred labels. */
  venue?: string | null;
  routerOrPool: string;
  pairAddress: string;
  path: string[];
  source: 'BSC_RPC_PANCAKE_V2_GETAMOUNTSOUT' | 'JUPITER_SWAP_V2_ORDER' | 'LIFI_V1_QUOTE';
  /** Pancake BSC hex block; Solana decimal contextSlot; empty if upstream omitted it. */
  blockNumber: string;
  fetchedAt: string;
  expiresAt: string;
  /** Router mathematical output excludes unknown token transfer taxes. */
  warning: string;
  unsignedRoute?: MarketUnsignedRoute | null;
}
export interface MarketUnsignedRoute {
  available: boolean;
  chain: MarketSwapChain;
  kind: 'EVM_CALL' | 'SOLANA_TX' | 'UNAVAILABLE';
  to?: string | null;
  valueWei?: string | null;
  data?: string | null;
  minOutAmount?: string | null;
  minOutAmountRaw?: string | null;
  deadline?: number | null;
  recipient?: string | null;
  transactionBase64?: string | null;
  reason?: string | null;
  warning?: string | null;
}
export interface MarketSwapRequest extends MarketQuoteRequest {
  confirmationText: string;
  quoteFetchedAt?: string;
}
/** Fresh execution-channel quote, distinct from read-only RPC/Li.Fi/Jupiter estimates. */
export interface BawMarketQuote {
  source: 'BINANCE_AGENTIC_WALLET';
  chain: MarketSwapChain;
  fromToken: string;
  tokenAddress: string;
  payAsset: MarketQuoteRequest['payAsset'];
  payAmount: string;
  outAmount: string;
  slippage: string;
  fetchedAt: string;
  expiresAt: string;
}
export interface MarketOrderStatus {
  runId: string;
  status: 'SUBMITTED' | 'SUCCEEDED' | 'FAILED' | 'UNKNOWN';
  orderId: string | null;
  txHash: string | null;
  actualOutAmount: string | null;
  /** Missing refund data never proves a full fill. */
  refunds: { amount: string; symbol: string; tokenAddress: string }[] | null;
}
/** Only returned after a real execution channel supplies a verified receipt. */
export interface MarketSwapResult {
  status: 'SUBMITTED' | 'SUCCEEDED';
  chain: MarketSwapChain;
  walletScope: string;
  txHash: string | null;
  orderId: string | null;
  quote: MarketQuote | BawMarketQuote;
  runId?: string;
}
