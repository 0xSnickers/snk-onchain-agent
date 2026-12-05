import type { ActiveWatchChain, WatchChain } from '@snk/contracts';
import { isAppApiError } from '@/core/http/apiError';

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const BASE58_CANDIDATE_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const WATCH_LABEL_MAX = 64;
export const WATCH_NOTE_MAX = 280;

export type WatchValidationErrorKey =
  | 'addressRequired'
  | 'chainMismatchBsc'
  | 'chainMismatchSol'
  | 'invalidEvmAddress'
  | 'invalidSolanaAddress'
  | 'labelTooLong'
  | 'noteTooLong';

export function isValidEvmAddress(address: string): boolean {
  return EVM_ADDRESS_RE.test(address.trim());
}

export function isValidSolanaAddress(address: string): boolean {
  const clean = address.trim();
  if (!BASE58_CANDIDATE_RE.test(clean)) return false;
  let value = 0n;
  for (const char of clean) {
    const idx = BASE58_ALPHABET.indexOf(char);
    if (idx < 0) return false;
    value = value * 58n + BigInt(idx);
  }
  const leadingZeros = clean.match(/^1*/)?.[0].length ?? 0;
  const decodedBytes = value === 0n ? 0 : Math.ceil(value.toString(16).length / 2);
  return leadingZeros + decodedBytes === 32;
}

export function validateWatchAddress(
  chain: ActiveWatchChain,
  rawAddress: string,
): WatchValidationErrorKey | null {
  const clean = rawAddress.trim();
  if (!clean) return 'addressRequired';

  if (chain === 'bsc') {
    if (isValidEvmAddress(clean)) return null;
    if (!clean.startsWith('0x') && isValidSolanaAddress(clean)) {
      return 'chainMismatchBsc';
    }
    return 'invalidEvmAddress';
  }

  if (isValidSolanaAddress(clean)) return null;
  if (clean.startsWith('0x') || isValidEvmAddress(clean)) {
    return 'chainMismatchSol';
  }
  return 'invalidSolanaAddress';
}

export function validateWatchMetadata(
  label: string,
  note: string,
): WatchValidationErrorKey | null {
  if (label.trim().length > WATCH_LABEL_MAX) return 'labelTooLong';
  if (note.trim().length > WATCH_NOTE_MAX) return 'noteTooLong';
  return null;
}

export function normalizeOptionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Strip non-printable control characters so untrusted labels/notes display safely as plain text. */
export function sanitizeUntrustedText(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

export function explorerAddressUrl(chain: WatchChain, address: string): string {
  const clean = address.trim();
  if (chain === 'solana') {
    return `https://solscan.io/account/${encodeURIComponent(clean)}`;
  }
  if (chain === 'ethereum') {
    return `https://etherscan.io/address/${encodeURIComponent(clean)}`;
  }
  if (chain === 'base') {
    return `https://basescan.org/address/${encodeURIComponent(clean)}`;
  }
  return `https://bscscan.com/address/${encodeURIComponent(clean)}`;
}

export function resolveWatchApiErrorKey(error: unknown): string | null {
  if (!isAppApiError(error)) return null;
  if (error.code === 'WATCH_WALLET_EXISTS') return 'watch.errors.exists';
  if (error.code === 'WATCH_WALLET_LIMIT') return 'watch.errors.limit';
  if (error.code === 'WATCH_WALLET_NOT_FOUND') return 'watch.errors.notFound';
  if (error.code === 'WATCH_ADDRESS_IS_TOKEN') return 'watch.errors.isToken';
  if (error.code === 'WATCH_ADDRESS_NOT_WALLET') return 'watch.errors.notWallet';
  return null;
}
