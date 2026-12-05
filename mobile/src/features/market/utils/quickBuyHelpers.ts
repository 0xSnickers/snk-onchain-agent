import type { TFunction } from 'i18next';
import type { MarketChain, MarketQuote, WalletHoldings } from '@snk/contracts';
import { sanitizeHttpsImageUrl } from '@/components/ui/TokenAvatar';
import { getErrorMessage, isAppApiError } from '@/core/http/apiError';
import { adaptiveDecimal, shortAddress } from '@/utils/format';
import { isOfficialUsdtAddress } from './officialTokens';

const DECIMAL_AMOUNT_RE = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const WSOL_MINT = 'So11111111111111111111111111111111111111112';

export function chainDisplayName(chain: MarketChain): string {
  return chain === 'solana' ? 'Solana' : 'BSC';
}

/**
 * Only accept credential-free HTTPS URLs and reject gmgn.ai / *.gmgn.ai hosts.
 */
export function sanitizeSwapImageUrl(url?: string | null): string | null {
  const safe = sanitizeHttpsImageUrl(url);
  if (!safe) return null;
  try {
    const host = new URL(safe).hostname.toLowerCase();
    if (host === 'gmgn.ai' || host.endsWith('.gmgn.ai')) return null;
    return safe;
  } catch {
    return null;
  }
}

export function isNonNegativeDecimal(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 120) return false;
  return DECIMAL_AMOUNT_RE.test(trimmed);
}

export function isPositiveDecimalAmount(value: string): boolean {
  const trimmed = value.trim();
  if (!isNonNegativeDecimal(trimmed)) return false;
  return /[1-9]/.test(trimmed);
}

/**
 * Exact BigInt comparison for non-negative decimal strings.
 * Returns -1 if a < b, 0 if a == b, 1 if a > b, or null if either is invalid.
 */
export function compareDecimalStrings(a: string, b: string): -1 | 0 | 1 | null {
  const cleanA = a.trim();
  const cleanB = b.trim();
  if (!isNonNegativeDecimal(cleanA) || !isNonNegativeDecimal(cleanB)) return null;
  const [intA, fracA = ''] = cleanA.split('.');
  const [intB, fracB = ''] = cleanB.split('.');
  const scale = Math.max(fracA.length, fracB.length);
  const scaledA = BigInt(intA + fracA.padEnd(scale, '0'));
  const scaledB = BigInt(intB + fracB.padEnd(scale, '0'));
  if (scaledA < scaledB) return -1;
  if (scaledA > scaledB) return 1;
  return 0;
}

export function formatDexLabel(dex: MarketQuote['dex']): string {
  if (dex === 'PANCAKESWAP_V2') return 'Pancake V2';
  if (dex === 'JUPITER') return 'Jupiter V2';
  if (dex === 'LIFI') return 'Li.Fi';
  return dex;
}

export function formatVenueLabel(venue: string | null | undefined): string | null {
  if (!venue) return null;
  const trimmed = venue.trim();
  if (!trimmed) return null;
  const normalized = trimmed.toLowerCase();
  if (normalized === 'fly') return 'Fly';
  if (normalized === 'sushiswap') return 'SushiSwap';
  return trimmed;
}

export function formatVendorLabel(quote: Pick<MarketQuote, 'dex' | 'venue'>): string {
  const dex = formatDexLabel(quote.dex);
  const venue = formatVenueLabel(quote.venue);
  return venue ? `${dex} · ${venue}` : dex;
}

export interface ChainAggregatorChip {
  id: 'jupiter' | 'lifi' | 'pancake';
  label: string;
  active: boolean;
  quoted: boolean;
}

/**
 * Returns connected aggregators for the active chain honestly without fabricating unavailable channels.
 */
export function getChainAggregators(
  chain: MarketChain,
  quote: Pick<MarketQuote, 'dex' | 'venue'> | null,
): ChainAggregatorChip[] {
  if (chain === 'solana') {
    const quoted = quote?.dex === 'JUPITER';
    return [{ id: 'jupiter', label: 'Jupiter V2', active: true, quoted }];
  }
  const lifiQuoted = quote?.dex === 'LIFI';
  const pancakeQuoted = quote?.dex === 'PANCAKESWAP_V2';
  return [
    {
      id: 'lifi',
      label: lifiQuoted && quote ? formatVendorLabel(quote) : 'Li.Fi',
      active: lifiQuoted,
      quoted: lifiQuoted,
    },
    {
      id: 'pancake',
      label: 'Pancake V2',
      active: pancakeQuoted,
      quoted: pancakeQuoted,
    },
  ];
}

export function formatQuoteFee(
  quote: MarketQuote | null,
  targetSymbol: string,
  t: TFunction,
): string {
  if (!quote || quote.feeAmount == null || !quote.feeAmount.trim()) {
    return t('quickBuy.feeUnknown');
  }
  const amount = adaptiveDecimal(quote.feeAmount);
  const feeAsset = quote.feeAsset?.trim();
  if (!feeAsset) return amount;
  if (feeAsset === WSOL_MINT) return `${amount} SOL`;
  if (feeAsset.toLowerCase() === quote.tokenAddress.toLowerCase()) {
    return `${amount} ${targetSymbol}`;
  }
  return `${amount} ${shortAddress(feeAsset)}`;
}

export interface SwapErrorPresentation {
  code: string;
  headline: string;
  detail: string | null;
}

export function formatQuickBuyError(error: unknown, chain: MarketChain, t: TFunction): string {
  const chainLabel = chainDisplayName(chain);
  const code = isAppApiError(error) ? String(error.code ?? '') : '';
  const detail = getErrorMessage(error, '');

  const prefixMap: Record<string, string> = {
    TOKEN_ADDRESS_INVALID: t('quickBuy.errorAddressInvalid', { chain: chainLabel }),
    TOKEN_NOT_FOUND: t('quickBuy.errorTokenNotFound'),
    TOKEN_RPC_UNSET: t('quickBuy.errorRpcUnset'),
    TOKEN_RPC_INVALID: t('quickBuy.errorRpcUnset'),
    TOKEN_RPC_CHAIN_MISMATCH: t('quickBuy.errorRpcUnset'),
    TOKEN_RPC_ERROR: t('quickBuy.errorRpcFailed'),
    TOKEN_RPC_RATE_LIMITED: t('quickBuy.errorRpcFailed'),
    QUOTE_UNAVAILABLE: t('quickBuy.quoteUnavailable'),
    QUOTE_UPSTREAM_RATE_LIMITED: t('quickBuy.errorQuoteRateLimited'),
    QUOTE_UPSTREAM_UNAVAILABLE: t('quickBuy.errorQuoteUpstream'),
    QUOTE_PAY_ASSET_INVALID: t('quickBuy.errorQuotePayAsset'),
    QUOTE_AMOUNT_INVALID: t('quickBuy.errorQuoteAmount'),
  };

  const localized = prefixMap[code];
  if (localized) {
    return code ? `${localized} (${code})` : localized;
  }
  if (detail) {
    return code ? `${detail} (${code})` : detail;
  }
  return t('quickBuy.errorRpcFailed');
}

export function presentSwapError(
  error: unknown,
  chain: MarketChain,
  t: TFunction,
): SwapErrorPresentation {
  const code = isAppApiError(error) && error.code ? String(error.code) : 'REQUEST_FAILED';
  const rawDetail = getErrorMessage(error, '').trim();

  const headlineMap: Record<string, string> = {
    EXECUTION_CHANNEL_UNAVAILABLE: t('quickBuy.swapErrChannelUnavailable'),
    INSUFFICIENT_BALANCE: t('quickBuy.swapErrInsufficientBalance'),
    SOLANA_WALLET_MISSING: t('quickBuy.swapErrSolanaWalletMissing'),
    CONFIRM_REQUIRED: t('quickBuy.swapErrConfirmRequired'),
    QUOTE_EXPIRED: t('quickBuy.swapErrQuoteExpired'),
    BALANCE_UNAVAILABLE: t('quickBuy.swapErrBalanceUnavailable'),
    WALLET_CHANGED: t('quickBuy.swapErrWalletChanged'),
    LEDGER_MISSING: t('quickBuy.swapErrLedgerMissing'),
    EXECUTION_RECEIPT_UNVERIFIED: t('quickBuy.swapErrReceiptUnverified'),
  };

  const headline = headlineMap[code] ?? formatQuickBuyError(error, chain, t);
  const detail = rawDetail && rawDetail !== headline ? rawDetail : null;
  return { code, headline, detail };
}

export interface LedgerPayBalance {
  balance: string | undefined;
  symbol: 'BNB' | 'USDT' | null;
  canMax: boolean;
}

export function resolveLedgerPayBalance(
  activeChain: MarketChain,
  payAsset: 'BNB' | 'SOL' | 'USDT',
  holdings: WalletHoldings | undefined,
  holdingsLoaded: boolean,
): LedgerPayBalance {
  if (activeChain !== 'bsc') {
    return { balance: undefined, symbol: null, canMax: false };
  }
  const symbol: 'BNB' | 'USDT' | null =
    payAsset === 'BNB' ? 'BNB' : payAsset === 'USDT' ? 'USDT' : null;
  if (!holdingsLoaded || !holdings || !symbol) {
    return { balance: undefined, symbol, canMax: false };
  }
  if (symbol === 'BNB') {
    const nativeBnb = holdings.assets.find((item) => item.kind === 'NATIVE');
    const balance = nativeBnb?.balance ?? '0';
    return { balance, symbol, canMax: isPositiveDecimalAmount(balance) };
  }
  const usdtFailed = holdings.failures.some((item) =>
    isOfficialUsdtAddress(item.contractAddress, 'bsc'),
  );
  if (usdtFailed) {
    return { balance: undefined, symbol, canMax: false };
  }
  const bscUsdt = holdings.assets.find((item) =>
    isOfficialUsdtAddress(item.contractAddress, 'bsc'),
  );
  if (!bscUsdt) {
    if (holdings.coverage === 'NATIVE_ONLY') {
      return { balance: undefined, symbol, canMax: false };
    }
    return { balance: '0', symbol, canMax: false };
  }
  const balance = bscUsdt.balance;
  return { balance, symbol, canMax: isPositiveDecimalAmount(balance) };
}
