import { Platform } from 'react-native';
import { safeStorage } from '@/core/utils/storage';
import { secureStorage } from '@/services/storage';
import {
  ACTIVE_CHAIN_STORAGE_KEY,
  resetWalletUiPersistenceForTest,
  useWalletUiStore,
} from './walletUiStore';

describe('useWalletUiStore activeChain persistence', () => {
  beforeEach(() => {
    resetWalletUiPersistenceForTest();
    useWalletUiStore.setState({ activeChain: 'bsc', chainHydrated: false });
  });

  it('persists activeChain changes and restores them on hydration (web/localStorage)', async () => {
    const setSpy = jest.spyOn(safeStorage, 'set');
    const getSpy = jest.spyOn(safeStorage, 'get');
    let stored: string | null = null;
    setSpy.mockImplementation((key, value) => {
      if (key === ACTIVE_CHAIN_STORAGE_KEY) stored = value;
    });
    getSpy.mockImplementation((key) => (key === ACTIVE_CHAIN_STORAGE_KEY ? stored : null));

    const prevOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    try {
      useWalletUiStore.getState().setActiveChain('solana');
      expect(useWalletUiStore.getState().activeChain).toBe('solana');
      expect(stored).toBe('solana');

      // Simulate full page reload: store resets to initial SSR default 'bsc', then hydrates.
      resetWalletUiPersistenceForTest();
      stored = 'solana';
      useWalletUiStore.setState({ activeChain: 'bsc', chainHydrated: false });
      await useWalletUiStore.getState().hydrateActiveChain();
      expect(useWalletUiStore.getState().activeChain).toBe('solana');
      expect(useWalletUiStore.getState().chainHydrated).toBe(true);

      // Corrupted/unsupported value falls back safely to 'bsc'.
      resetWalletUiPersistenceForTest();
      stored = 'ethereum';
      useWalletUiStore.setState({ activeChain: 'bsc', chainHydrated: false });
      await useWalletUiStore.getState().hydrateActiveChain();
      expect(useWalletUiStore.getState().activeChain).toBe('bsc');
      expect(useWalletUiStore.getState().chainHydrated).toBe(true);

      // Cross-tab storage event updates activeChain immediately.
      useWalletUiStore.getState().syncActiveChainFromStorage('solana');
      expect(useWalletUiStore.getState().activeChain).toBe('solana');
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: prevOs });
      setSpy.mockRestore();
      getSpy.mockRestore();
    }
  });

  it('persists and hydrates via secureStorage on native without clobbering user selection', async () => {
    const prevOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    const setItemSpy = jest.spyOn(secureStorage, 'setItem').mockResolvedValue();
    let resolveGet!: (val: string | null) => void;
    const getItemSpy = jest
      .spyOn(secureStorage, 'getItem')
      .mockImplementation(() => new Promise((r) => { resolveGet = r; }));

    try {
      const hydration = useWalletUiStore.getState().hydrateActiveChain();
      // User switches to 'bsc' before slow native storage resolves 'solana'.
      useWalletUiStore.getState().setActiveChain('bsc');
      resolveGet('solana');
      await hydration;
      expect(useWalletUiStore.getState().activeChain).toBe('bsc');
      expect(setItemSpy).toHaveBeenCalledWith(ACTIVE_CHAIN_STORAGE_KEY, 'bsc');
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: prevOs });
      setItemSpy.mockRestore();
      getItemSpy.mockRestore();
    }
  });
});
