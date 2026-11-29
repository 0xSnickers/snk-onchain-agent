import { useCallback, useEffect, useState } from 'react';
import type { MarketChain } from '@snk/contracts';

export const ACTIVE_CHAIN_STORAGE_KEY = 'app.activeChain';
const ACTIVE_CHAIN_EVENT = 'snk:active-chain-changed';

export function isMarketChain(value: unknown): value is MarketChain {
  return value === 'bsc' || value === 'solana';
}

export function readStoredActiveChain(): MarketChain {
  try {
    if (typeof window === 'undefined') return 'bsc';
    const raw = window.localStorage.getItem(ACTIVE_CHAIN_STORAGE_KEY);
    return isMarketChain(raw) ? raw : 'bsc';
  } catch {
    return 'bsc';
  }
}

export function writeStoredActiveChain(chain: MarketChain): void {
  if (!isMarketChain(chain)) return;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ACTIVE_CHAIN_STORAGE_KEY, chain);
      window.dispatchEvent(new CustomEvent<MarketChain>(ACTIVE_CHAIN_EVENT, { detail: chain }));
    }
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

/** Unified cached active chain across all web views and browser tabs. */
export function useActiveChain(): [MarketChain, (next: MarketChain) => void] {
  const [chain, setChainState] = useState<MarketChain>(readStoredActiveChain);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onStorage = (event: StorageEvent) => {
      if (event.key === ACTIVE_CHAIN_STORAGE_KEY && isMarketChain(event.newValue)) {
        setChainState(event.newValue);
      }
    };
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<MarketChain>).detail;
      if (isMarketChain(detail)) setChainState(detail);
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(ACTIVE_CHAIN_EVENT, onCustom);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(ACTIVE_CHAIN_EVENT, onCustom);
    };
  }, []);

  const setChain = useCallback((next: MarketChain) => {
    if (!isMarketChain(next)) return;
    setChainState(next);
    writeStoredActiveChain(next);
  }, []);

  return [chain, setChain];
}
