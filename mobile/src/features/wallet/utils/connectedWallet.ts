import type { MarketChain, WalletAddress, WalletHoldings, WalletStatus } from '@snk/contracts';
import { resolveEffectiveConnectState } from './bawConnect';

const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const EVM_ZERO_ADDRESS_RE = /^0x0{40}$/i;
const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidEvmAddress(address?: string | null): address is string {
  if (!address) return false;
  const trimmed = address.trim();
  return EVM_ADDRESS_RE.test(trimmed) && !EVM_ZERO_ADDRESS_RE.test(trimmed);
}

export function isValidSolanaAddress(address?: string | null): address is string {
  if (!address) return false;
  return SOLANA_ADDRESS_RE.test(address.trim());
}

export function isValidAddressForChain(chain: MarketChain, address?: string | null): address is string {
  return chain === 'solana' ? isValidSolanaAddress(address) : isValidEvmAddress(address);
}

export function isWalletConnected(status?: WalletStatus | null): boolean {
  return resolveEffectiveConnectState(status) === 'CONNECTED';
}

export function resolveConnectedAddresses(status?: WalletStatus | null): WalletAddress[] {
  if (!isWalletConnected(status)) return [];
  const raw = status?.addresses ?? [];
  return raw.filter((item) => {
    const addr = item.address?.trim();
    if (!addr) return false;
    if (item.binanceChainId === '56') return isValidEvmAddress(addr);
    if (item.binanceChainId === 'CT_501') return isValidSolanaAddress(addr);
    return true;
  });
}

export function resolveConnectedAddressForChain(
  status: WalletStatus | null | undefined,
  chain: MarketChain,
): WalletAddress | null {
  const list = resolveConnectedAddresses(status);
  if (list.length === 0) return null;
  if (chain === 'bsc') {
    return list.find((item) => item.binanceChainId === '56' && isValidEvmAddress(item.address)) ?? null;
  }
  return list.find((item) => item.binanceChainId === 'CT_501' && isValidSolanaAddress(item.address)) ?? null;
}

export function buildWalletScopeForAddress(chain: MarketChain, address: string): string {
  const trimmed = address.trim();
  return chain === 'solana' ? `SOLANA:${trimmed}` : `EVM:${trimmed.toLowerCase()}`;
}

export function isHoldingsChainMatching(chainId: string | undefined, chain: MarketChain): boolean {
  if (!chainId) return false;
  const norm = chainId.trim().toLowerCase();
  if (chain === 'bsc') return norm === '56' || norm === 'bsc' || norm === 'bnb';
  return norm === 'ct_501' || norm === 'solana' || norm === 'sol';
}

/**
 * Verifies that a /wallet/holdings payload belongs strictly to the connected
 * wallet's real status.addresses entry for the active chain, blocking stale
 * ledger responses from masquerading as connected wallet balances.
 */
export function isHoldingsMatchingConnectedWallet(
  holdings: WalletHoldings | undefined,
  status: WalletStatus | null | undefined,
  chain: MarketChain,
): holdings is WalletHoldings {
  if (!holdings || !isWalletConnected(status)) return false;
  if (holdings.source?.toUpperCase().includes('LEDGER')) return false;
  if (holdings.addressSource != null && holdings.addressSource !== 'WALLET_STATUS_ADDRESSES') {
    return false;
  }
  const expected = resolveConnectedAddressForChain(status, chain);
  if (!expected) return false;
  if (!isHoldingsChainMatching(holdings.chainId, chain)) return false;
  const actualAddr = holdings.address?.trim() ?? '';
  if (!actualAddr) return false;
  if (chain === 'bsc') {
    return actualAddr.toLowerCase() === expected.address.trim().toLowerCase();
  }
  return actualAddr === expected.address.trim();
}
