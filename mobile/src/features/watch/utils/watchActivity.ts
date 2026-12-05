import type { TFunction } from 'i18next';
import type { WatchActivityList, WatchedWalletEvent } from '@snk/contracts';
import { isAppApiError } from '@/core/http/apiError';
import { adaptiveDecimal, shortAddress, tokenUsd } from '@/utils/format';
import { explorerTxUrl } from '@/utils/platform';
import { sanitizeUntrustedText } from './watchAddress';

const ACTIVITY_ERROR_KEYS: Record<string, string> = {
  WATCH_RPC_UNSET: 'watch.activity.errors.rpcUnset',
  WATCH_RPC_INVALID: 'watch.activity.errors.rpcInvalid',
  WATCH_RPC_CHAIN_MISMATCH: 'watch.activity.errors.rpcChainMismatch',
  WATCH_RPC_RATE_LIMITED: 'watch.activity.errors.rpcRateLimited',
  WATCH_RPC_ERROR: 'watch.activity.errors.rpcError',
  WATCH_RPC_DATA_UNAVAILABLE: 'watch.activity.errors.rpcDataUnavailable',
  WATCH_STORAGE_ERROR: 'watch.activity.errors.storageError',
  WATCH_WALLET_NOT_FOUND: 'watch.errors.notFound',
  VALIDATION_ERROR: 'watch.activity.errors.validationError',
};

const MAX_IMAGE_URL_LENGTH = 2048;

export interface WatchActivityErrorInfo {
  code: string;
  i18nKey: string | null;
  isRpcUnset: boolean;
}

export function resolveWatchActivityError(error: unknown): WatchActivityErrorInfo {
  const rawCode =
    isAppApiError(error) && error.code !== undefined ? String(error.code) : 'ERROR';
  const i18nKey = ACTIVITY_ERROR_KEYS[rawCode] ?? null;
  return {
    code: rawCode,
    i18nKey,
    isRpcUnset: rawCode === 'WATCH_RPC_UNSET',
  };
}

/**
 * Only accept credential-free HTTPS URLs and reject gmgn.ai / *.gmgn.ai hosts.
 */
export function sanitizeActivityImageUrl(value?: string | null): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_URL_LENGTH) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password || !parsed.hostname) return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'gmgn.ai' || host.endsWith('.gmgn.ai')) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export interface SignedDeltaDisplay {
  text: string;
  unsignedText: string;
  sign: 'in' | 'out' | 'neutral';
  isRaw: boolean;
}

function formatCompactUnsignedUi(rawNumeric: string): string | null {
  const num = Number(rawNumeric);
  if (!Number.isFinite(num)) return null;
  const abs = Math.abs(num);
  if (abs < 1_000) return null;
  const trimZeros = (val: string) => val.replace(/\.0+$|(\.\d*[1-9])0+$/, '$1');
  if (abs >= 1_000_000_000) return `${trimZeros((abs / 1_000_000_000).toFixed(2))}B`;
  if (abs >= 1_000_000) return `${trimZeros((abs / 1_000_000).toFixed(2))}M`;
  return `${trimZeros((abs / 1_000).toFixed(2))}K`;
}

/**
 * 格式化钱包有符号资产变化（正入负出），保留十进制字符串精度；
 * 当仅提供 amountRaw 时标明 raw，绝不误标为人类可读小数或买卖方向。
 */
export function formatSignedDelta(
  amountUi: string | null,
  amountRaw: string | null,
): SignedDeltaDisplay {
  const useRaw = amountUi == null && amountRaw != null;
  const sourceValue = useRaw ? amountRaw : amountUi;
  if (sourceValue == null) {
    return { text: '—', unsignedText: '—', sign: 'neutral', isRaw: false };
  }
  const formatted = adaptiveDecimal(sourceValue);
  if (formatted === '—') {
    return { text: '—', unsignedText: '—', sign: 'neutral', isRaw: useRaw };
  }
  const compact = !useRaw ? formatCompactUnsignedUi(sourceValue) : null;
  if (formatted.startsWith('-')) {
    const unsigned = compact ?? formatted.slice(1);
    return { text: `-${unsigned}`, unsignedText: unsigned, sign: 'out', isRaw: useRaw };
  }
  if (formatted === '0') {
    return { text: '0', unsignedText: '0', sign: 'neutral', isRaw: useRaw };
  }
  const unsigned = compact ?? formatted;
  return { text: `+${unsigned}`, unsignedText: unsigned, sign: 'in', isRaw: useRaw };
}

export type ActivityTypeKey = 'BUY' | 'SELL' | 'TX_IN' | 'TX_OUT' | 'TRANSFER' | 'UNKNOWN';
export type ActivityTone = 'buy' | 'sell' | 'txIn' | 'txOut' | 'neutral';

export function resolveActivityTypeDisplay(
  event: Pick<WatchedWalletEvent, 'direction'>,
  sign: SignedDeltaDisplay['sign'],
): { key: ActivityTypeKey; tone: ActivityTone } {
  if (event.direction === 'BUY') return { key: 'BUY', tone: 'buy' };
  if (event.direction === 'SELL') return { key: 'SELL', tone: 'sell' };
  if (event.direction === 'TRANSFER') {
    if (sign === 'in') return { key: 'TX_IN', tone: 'txIn' };
    if (sign === 'out') return { key: 'TX_OUT', tone: 'txOut' };
    return { key: 'TRANSFER', tone: 'neutral' };
  }
  return { key: 'UNKNOWN', tone: 'neutral' };
}

export function formatActivityAmountCell(
  event: Pick<
    WatchedWalletEvent,
    'direction' | 'amountUi' | 'amountRaw' | 'tradeAmountUi' | 'counterparty'
  >,
  t: TFunction,
): {
  primaryText: string;
  counterpartyText: string | null;
  sign: SignedDeltaDisplay['sign'];
  isRaw: boolean;
} {
  const isTrade = event.direction === 'BUY' || event.direction === 'SELL';
  const delta = formatSignedDelta(
    isTrade && event.tradeAmountUi ? event.tradeAmountUi : event.amountUi,
    event.amountRaw,
  );
  const primaryText = isTrade ? delta.unsignedText : delta.text;
  const safeCounterparty = sanitizeUntrustedText(event.counterparty);

  let counterpartyText: string | null = null;
  if (event.direction === 'TRANSFER' && safeCounterparty) {
    const addr = shortAddress(safeCounterparty);
    if (delta.sign === 'in') {
      counterpartyText = t('watch.activity.counterparty.from', { address: addr });
    } else if (delta.sign === 'out') {
      counterpartyText = t('watch.activity.counterparty.to', { address: addr });
    } else {
      counterpartyText = addr;
    }
  }

  return { primaryText, counterpartyText, sign: delta.sign, isRaw: delta.isRaw };
}

function resolveQuoteSymbol(
  event: Pick<WatchedWalletEvent, 'chain' | 'quoteTokenAddress' | 'quoteTokenSymbol'>,
): string | null {
  const safe = sanitizeUntrustedText(event.quoteTokenSymbol);
  if (safe) return safe;
  if (event.quoteTokenAddress === 'native') return event.chain === 'solana' ? 'SOL' : 'BNB';
  return null;
}

export function formatActivityPriceCell(
  event: Pick<
    WatchedWalletEvent,
    | 'chain'
    | 'direction'
    | 'valueUsd'
    | 'tradeAmountUi'
    | 'priceQuote'
    | 'quoteTokenAddress'
    | 'quoteTokenSymbol'
  >,
): string | null {
  if (event.direction !== 'BUY' && event.direction !== 'SELL') return null;
  if (event.valueUsd && event.tradeAmountUi) {
    const usd = Number(event.valueUsd);
    const qty = Number(event.tradeAmountUi);
    if (Number.isFinite(usd) && Number.isFinite(qty) && usd > 0 && qty > 0) {
      const unitUsd = usd / qty;
      const formatted = tokenUsd(unitUsd.toFixed(12).replace(/\.?0+$/, ''));
      if (formatted !== '—') return formatted;
    }
  }
  if (event.priceQuote) {
    const quoteSym = resolveQuoteSymbol(event);
    const formatted = adaptiveDecimal(event.priceQuote);
    if (formatted !== '—') return quoteSym ? `${formatted} ${quoteSym}` : formatted;
  }
  return null;
}

export function formatActivityTotalCell(
  event: Pick<
    WatchedWalletEvent,
    'chain' | 'valueUsd' | 'quoteAmountUi' | 'quoteTokenAddress' | 'quoteTokenSymbol'
  >,
  emptyCell: string,
): { primaryText: string; secondaryText: string | null; hasValue: boolean } {
  const hasUsd = event.valueUsd != null && event.valueUsd.trim() !== '';
  const quoteSym = resolveQuoteSymbol(event);
  const formattedQuote =
    event.quoteAmountUi != null && event.quoteAmountUi.trim() !== ''
      ? adaptiveDecimal(event.quoteAmountUi)
      : '—';
  const quoteText =
    formattedQuote !== '—' ? (quoteSym ? `${formattedQuote} ${quoteSym}` : formattedQuote) : null;

  if (hasUsd) {
    return {
      primaryText: tokenUsd(event.valueUsd),
      secondaryText: quoteText,
      hasValue: true,
    };
  }
  if (quoteText) {
    return { primaryText: quoteText, secondaryText: null, hasValue: true };
  }
  return { primaryText: emptyCell, secondaryText: null, hasValue: false };
}

export function formatActivityAge(
  iso: string | null | undefined,
  t: TFunction,
  nowMs: number = Date.now(),
): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 10) return t('watch.activity.age.justNow');
  if (diffSec < 60) return t('watch.activity.age.secondsAgo', { count: diffSec });
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t('watch.activity.age.minutesAgo', { count: diffMin });
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return t('watch.activity.age.hoursAgo', { count: diffHour });
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return t('watch.activity.age.daysAgo', { count: diffDay });
  return iso.slice(0, 10);
}

export interface EventTokenMeta {
  displaySymbol: string;
  avatarSymbol: string;
  avatarFallbackText?: string;
  isNative: boolean;
  safeTokenName: string;
}

export function resolveEventTokenMeta(event: WatchedWalletEvent): EventTokenMeta {
  const safeSymbol = sanitizeUntrustedText(event.tokenSymbol);
  const safeTokenName = sanitizeUntrustedText(event.tokenName);
  const isNative = event.tokenAddress === 'native';
  const nativeSymbol = event.chain === 'solana' ? 'SOL' : 'BNB';

  if (safeSymbol) {
    return {
      displaySymbol: safeSymbol,
      avatarSymbol: safeSymbol,
      isNative,
      safeTokenName,
    };
  }

  if (isNative) {
    return {
      displaySymbol: nativeSymbol,
      avatarSymbol: nativeSymbol,
      isNative: true,
      safeTokenName,
    };
  }

  const shortMint = shortAddress(event.tokenAddress);
  return {
    displaySymbol: shortMint,
    avatarSymbol: shortMint,
    avatarFallbackText: '◈',
    isNative: false,
    safeTokenName,
  };
}

export function resolveEventExplorerUrl(event: WatchedWalletEvent): string {
  const candidate = event.explorerUrl?.trim() ?? '';
  if (/^https:\/\//i.test(candidate)) {
    return candidate;
  }
  return explorerTxUrl(event.chain, event.txHash);
}

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function getTodayShanghaiDate(nowMs: number = Date.now()): string {
  return new Date(nowMs + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}

export function isValidShanghaiDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1970-01-01') return false;
  const parsed = Date.parse(`${value}T00:00:00+08:00`);
  if (!Number.isFinite(parsed)) return false;
  return new Date(parsed + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10) === value;
}

export function shiftShanghaiDate(date: string, deltaDays: number): string {
  if (!isValidShanghaiDate(date)) return getTodayShanghaiDate();
  const baseMs = Date.parse(`${date}T00:00:00+08:00`);
  return new Date(baseMs + deltaDays * DAY_MS + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}

export function resolveCoverageI18nKey(coverage: WatchActivityList['coverage']): string {
  if (coverage === 'SOLANA_DAY_ADDRESS_SIGNATURES') {
    return 'watch.activity.coverage.solanaDay';
  }
  if (coverage === 'BSC_DAY_ERC20_LOGS') {
    return 'watch.activity.coverage.bscDay';
  }
  return coverage === 'BSC_RECENT_100_BLOCKS_THEN_INCREMENTAL_ERC20'
    ? 'watch.activity.coverage.bsc'
    : 'watch.activity.coverage.solana';
}

export function resolveSourceI18nKey(source: string): string | null {
  if (source === 'SOLANA_RPC_TOKEN_BALANCE_DELTA') {
    return 'watch.activity.sources.SOLANA_RPC_TOKEN_BALANCE_DELTA';
  }
  if (source === 'SOLANA_RPC_SYSTEM_TRANSFER') {
    return 'watch.activity.sources.SOLANA_RPC_SYSTEM_TRANSFER';
  }
  if (source === 'BSC_RPC_ERC20_TRANSFER') {
    return 'watch.activity.sources.BSC_RPC_ERC20_TRANSFER';
  }
  return null;
}
