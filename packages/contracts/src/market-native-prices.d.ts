export interface MarketNativePrices {
  source: 'CHAINLINK';
  /** Both BNB/USD and SOL/USD official feeds are read on BSC mainnet. */
  quoteChain: 'bsc';
  bnbPriceUsd: string | null;
  solPriceUsd: string | null;
  /** ISO timestamp when this response was assembled, not individual feed sampling times. */
  fetchedAt: string;
}
