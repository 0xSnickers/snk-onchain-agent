import { Platform } from 'react-native';
import { create } from 'zustand';
import type { MarketChain } from '@snk/contracts';
import { safeStorage, storageKey } from '@/core/utils/storage';
import { secureStorage } from '@/services/storage';

export const ACTIVE_CHAIN_STORAGE_KEY = storageKey('activeChain');

export function isMarketChain(value: unknown): value is MarketChain {
  return value === 'bsc' || value === 'solana';
}

export interface QuickBuyTarget {
  symbol: string;
  name: string;
  address: string;
  chain: MarketChain;
  priceUsd: string | null;
  changePercent: number | null;
  volumeUsd: number | null;
  imageUrl?: string | null;
}

interface WalletUiState {
  activeChain: MarketChain;
  chainHydrated: boolean;
  selectedWalletScope: string | undefined;
  balanceHidden: boolean;
  quickBuyTarget: QuickBuyTarget | null;
  lastQuickBuyTarget: QuickBuyTarget | null;
  settingsSheetOpen: boolean;
  toastMessage: string | null;
  setActiveChain: (chain: MarketChain) => void;
  hydrateActiveChain: () => Promise<void>;
  syncActiveChainFromStorage: (value: string | null) => void;
  setSelectedWalletScope: (scope: string | undefined) => void;
  toggleBalanceHidden: () => void;
  openQuickBuy: (target: QuickBuyTarget) => void;
  closeQuickBuy: () => void;
  openSettingsSheet: () => void;
  closeSettingsSheet: () => void;
  showToast: (message: string) => void;
  clearToast: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let chainTouched = false;

export function resetWalletUiPersistenceForTest() {
  chainTouched = false;
  safeStorage.remove(ACTIVE_CHAIN_STORAGE_KEY);
}

export const useWalletUiStore = create<WalletUiState>((set) => ({
  // Keep the first browser render identical to static HTML; RootLayout hydrates immediately on mount.
  activeChain: 'bsc',
  chainHydrated: false,
  selectedWalletScope: undefined,
  balanceHidden: false,
  quickBuyTarget: null,
  lastQuickBuyTarget: null,
  settingsSheetOpen: false,
  toastMessage: null,
  setActiveChain: (activeChain) => {
    if (!isMarketChain(activeChain)) return;
    chainTouched = true;
    set({ activeChain, chainHydrated: true });
    if (Platform.OS === 'web') {
      safeStorage.set(ACTIVE_CHAIN_STORAGE_KEY, activeChain);
    } else {
      void secureStorage.setItem(ACTIVE_CHAIN_STORAGE_KEY, activeChain);
    }
  },
  async hydrateActiveChain() {
    if (Platform.OS === 'web') {
      const saved = safeStorage.get(ACTIVE_CHAIN_STORAGE_KEY);
      if (!chainTouched && isMarketChain(saved)) {
        set({ activeChain: saved, chainHydrated: true });
      } else {
        set({ chainHydrated: true });
      }
      return;
    }
    try {
      const saved = await secureStorage.getItem(ACTIVE_CHAIN_STORAGE_KEY);
      if (!chainTouched && isMarketChain(saved)) {
        set({ activeChain: saved, chainHydrated: true });
        return;
      }
    } catch {
      // Fall back to default chain when local storage is unavailable.
    }
    set({ chainHydrated: true });
  },
  syncActiveChainFromStorage: (value) => {
    if (isMarketChain(value)) {
      chainTouched = true;
      set({ activeChain: value, chainHydrated: true });
    }
  },
  setSelectedWalletScope: (selectedWalletScope) => set({ selectedWalletScope }),
  toggleBalanceHidden: () => set((state) => ({ balanceHidden: !state.balanceHidden })),
  openQuickBuy: (quickBuyTarget) => set({ quickBuyTarget, lastQuickBuyTarget: quickBuyTarget }),
  closeQuickBuy: () => set({ quickBuyTarget: null }),
  openSettingsSheet: () => set({ settingsSheetOpen: true }),
  closeSettingsSheet: () => set({ settingsSheetOpen: false }),
  showToast: (toastMessage) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toastMessage });
    toastTimer = setTimeout(() => {
      set({ toastMessage: null });
      toastTimer = null;
    }, 2200);
    if (typeof toastTimer === 'object' && 'unref' in toastTimer) {
      toastTimer.unref();
    }
  },
  clearToast: () => {
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = null;
    set({ toastMessage: null });
  },
}));
