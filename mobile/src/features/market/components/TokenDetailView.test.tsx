import { useEffect, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, usePathname } from 'expo-router';
import { VaultShell } from '@/components/layout/VaultShell';
import {
  OFFICIAL_BSC_USDT_ADDRESS,
  OFFICIAL_SOLANA_USDT_MINT,
  USDT_ICON_ASSET,
} from '@/components/ui/UsdtIcon';
import { safeStorage } from '@/core/utils/storage';
import { marketApi } from '@/features/market/api/marketApi';
import { walletApi } from '@/features/wallet/api/walletApi';
import {
  ACTIVE_CHAIN_STORAGE_KEY,
  resetWalletUiPersistenceForTest,
  useWalletUiStore,
} from '@/features/wallet/store/walletUiStore';
import { secureStorage } from '@/services/storage';
import { renderWithProviders } from '@/test/render';
import { TokenDetailView } from './TokenDetailView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) },
  usePathname: jest.fn(() => '/token/bsc/0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82'),
  useLocalSearchParams: jest.fn(() => ({
    chain: 'bsc',
    address: '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82',
  })),
}));

const BSC_TOKEN_ADDR = '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82';
const SOL_TOKEN_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

function ColdStartHost({ children }: { children: ReactNode }) {
  useEffect(() => {
    void useWalletUiStore.getState().hydrateActiveChain();
  }, []);
  return <>{children}</>;
}

describe('TokenDetailView (H-2 positions unmount & M-2 chain hydration race)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    resetWalletUiPersistenceForTest();
    useWalletUiStore.setState({
      activeChain: 'bsc',
      chainHydrated: false,
      quickBuyTarget: null,
      lastQuickBuyTarget: null,
      toastMessage: null,
    });
    jest.spyOn(walletApi, 'health').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      mode: 'local-wallet-companion',
    });
    jest.spyOn(marketApi, 'resolveToken').mockResolvedValue({
      chain: 'bsc',
      address: BSC_TOKEN_ADDR,
      symbol: 'Cake',
      name: 'PancakeSwap Token',
      decimals: 18,
      imageUrl: null,
      pair: null,
      sources: ['BSC_RPC_ERC20'],
      fetchedAt: '2026-11-28T10:00:00Z',
    });
  });

  it('does not mount TokenTrackedPositionsCard or request /market/kline/positions on default detail path', async () => {
    (usePathname as jest.Mock).mockReturnValue(`/token/bsc/${BSC_TOKEN_ADDR}`);
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      chain: 'bsc',
      address: BSC_TOKEN_ADDR,
    });
    const positionsSpy = jest.spyOn(marketApi, 'klinePositions');

    const screen = await renderWithProviders(
      <VaultShell activeTab="market">
        <TokenDetailView />
      </VaultShell>,
    );

    await waitFor(() => expect(screen.getByTestId('token-detail-view')).toBeTruthy());
    expect(screen.queryByTestId('token-tracked-positions-card')).toBeNull();
    expect(screen.queryByTestId('token-positions-summary')).toBeNull();
    expect(positionsSpy).not.toHaveBeenCalled();

    // Toggling KOL marks does not trigger positions API either
    await fireEvent.press(screen.getByTestId('token-toggle-kol'));
    await fireEvent.press(screen.getByTestId('token-toggle-kol'));
    expect(positionsSpy).not.toHaveBeenCalled();
  });

  it('keeps manual top-bar ChainDropdown switches on BSC and Solana detail pages without reverting', async () => {
    (usePathname as jest.Mock).mockReturnValue(`/token/bsc/${BSC_TOKEN_ADDR}`);
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      chain: 'bsc',
      address: BSC_TOKEN_ADDR,
    });

    const bscScreen = await renderWithProviders(
      <VaultShell activeTab="market">
        <TokenDetailView />
      </VaultShell>,
    );

    await waitFor(() => expect(bscScreen.getByTestId('chain-dropdown-label').props.children).toBe('BSC'));

    await fireEvent.press(bscScreen.getByTestId('chain-dropdown-trigger'));
    await fireEvent.press(bscScreen.getByTestId('chain-dropdown-option-solana'));

    expect(useWalletUiStore.getState().activeChain).toBe('solana');
    expect(bscScreen.getByTestId('chain-dropdown-label').props.children).toBe('Solana');

    // Local re-renders inside TokenDetailView must never pull activeChain back to route chain
    await fireEvent.press(bscScreen.getByTestId('token-interval-15m'));
    expect(useWalletUiStore.getState().activeChain).toBe('solana');
    expect(bscScreen.getByTestId('chain-dropdown-label').props.children).toBe('Solana');
    await bscScreen.unmount();

    // Mirror case on Solana detail route: switching top-bar to BSC remains BSC
    (usePathname as jest.Mock).mockReturnValue(`/token/solana/${SOL_TOKEN_MINT}`);
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      chain: 'solana',
      address: SOL_TOKEN_MINT,
    });
    jest.spyOn(marketApi, 'resolveToken').mockResolvedValue({
      chain: 'solana',
      address: SOL_TOKEN_MINT,
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
      imageUrl: null,
      pair: null,
      sources: ['SOLANA_RPC'],
      fetchedAt: '2026-11-28T10:00:00Z',
    });

    const solScreen = await renderWithProviders(
      <VaultShell activeTab="market">
        <TokenDetailView />
      </VaultShell>,
    );

    await waitFor(() => expect(solScreen.getByTestId('chain-dropdown-label').props.children).toBe('Solana'));
    await fireEvent.press(solScreen.getByTestId('chain-dropdown-trigger'));
    await fireEvent.press(solScreen.getByTestId('chain-dropdown-option-bsc'));

    expect(useWalletUiStore.getState().activeChain).toBe('bsc');
    expect(solScreen.getByTestId('chain-dropdown-label').props.children).toBe('BSC');
  });

  it('prevents persisted localStorage chain from overwriting deep-link chain on web cold start (BSC and Solana)', async () => {
    const prevOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    let stored: string | null = 'solana';
    const getSpy = jest
      .spyOn(safeStorage, 'get')
      .mockImplementation((key) => (key === ACTIVE_CHAIN_STORAGE_KEY ? stored : null));
    const setSpy = jest.spyOn(safeStorage, 'set').mockImplementation((key, value) => {
      if (key === ACTIVE_CHAIN_STORAGE_KEY) stored = value;
    });

    try {
      // Cold-start /token/bsc/<addr> while localStorage persisted 'solana'
      resetWalletUiPersistenceForTest();
      stored = 'solana';
      useWalletUiStore.setState({ activeChain: 'bsc', chainHydrated: false });
      (usePathname as jest.Mock).mockReturnValue(`/token/bsc/${BSC_TOKEN_ADDR}`);
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        chain: 'bsc',
        address: BSC_TOKEN_ADDR,
      });

      const bscScreen = await renderWithProviders(
        <ColdStartHost>
          <VaultShell activeTab="market">
            <TokenDetailView />
          </VaultShell>
        </ColdStartHost>,
      );

      await waitFor(() => expect(useWalletUiStore.getState().chainHydrated).toBe(true));
      expect(useWalletUiStore.getState().activeChain).toBe('bsc');
      expect(bscScreen.getByTestId('chain-dropdown-label').props.children).toBe('BSC');

      // Manual switch after cold start still stays on user choice
      await fireEvent.press(bscScreen.getByTestId('chain-dropdown-trigger'));
      await fireEvent.press(bscScreen.getByTestId('chain-dropdown-option-solana'));
      expect(useWalletUiStore.getState().activeChain).toBe('solana');
      expect(bscScreen.getByTestId('chain-dropdown-label').props.children).toBe('Solana');
      await bscScreen.unmount();

      // Cold-start /token/solana/<mint> while localStorage persisted 'bsc'
      resetWalletUiPersistenceForTest();
      stored = 'bsc';
      useWalletUiStore.setState({ activeChain: 'bsc', chainHydrated: false });
      (usePathname as jest.Mock).mockReturnValue(`/token/solana/${SOL_TOKEN_MINT}`);
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        chain: 'solana',
        address: SOL_TOKEN_MINT,
      });
      jest.spyOn(marketApi, 'resolveToken').mockResolvedValue({
        chain: 'solana',
        address: SOL_TOKEN_MINT,
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
        imageUrl: null,
        pair: null,
        sources: ['SOLANA_RPC'],
        fetchedAt: '2026-11-28T10:00:00Z',
      });

      const solScreen = await renderWithProviders(
        <ColdStartHost>
          <VaultShell activeTab="market">
            <TokenDetailView />
          </VaultShell>
        </ColdStartHost>,
      );

      await waitFor(() => expect(useWalletUiStore.getState().chainHydrated).toBe(true));
      expect(useWalletUiStore.getState().activeChain).toBe('solana');
      expect(solScreen.getByTestId('chain-dropdown-label').props.children).toBe('Solana');
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: prevOs });
      getSpy.mockRestore();
      setSpy.mockRestore();
    }
  });

  it('prevents delayed native secureStorage hydration from clobbering a BSC deep link', async () => {
    const prevOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    let resolveStored!: (val: string | null) => void;
    const getItemSpy = jest
      .spyOn(secureStorage, 'getItem')
      .mockImplementation(() => new Promise((resolve) => { resolveStored = resolve; }));
    const setItemSpy = jest.spyOn(secureStorage, 'setItem').mockResolvedValue();

    try {
      resetWalletUiPersistenceForTest();
      useWalletUiStore.setState({ activeChain: 'bsc', chainHydrated: false });
      (usePathname as jest.Mock).mockReturnValue(`/token/bsc/${BSC_TOKEN_ADDR}`);
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        chain: 'bsc',
        address: BSC_TOKEN_ADDR,
      });

      const hydration = useWalletUiStore.getState().hydrateActiveChain();
      const screen = await renderWithProviders(
        <VaultShell activeTab="market">
          <TokenDetailView />
        </VaultShell>,
      );

      resolveStored('solana');
      await hydration;

      expect(useWalletUiStore.getState().activeChain).toBe('bsc');
      expect(screen.getByTestId('chain-dropdown-label').props.children).toBe('BSC');
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: prevOs });
      getItemSpy.mockRestore();
      setItemSpy.mockRestore();
    }
  });

  it('renders bundled official Tether icon in TokenDetailHeader for official BSC and Solana USDT', async () => {
    (usePathname as jest.Mock).mockReturnValue(`/token/bsc/${OFFICIAL_BSC_USDT_ADDRESS}`);
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      chain: 'bsc',
      address: OFFICIAL_BSC_USDT_ADDRESS,
    });
    jest.spyOn(marketApi, 'resolveToken').mockResolvedValueOnce({
      chain: 'bsc',
      address: OFFICIAL_BSC_USDT_ADDRESS,
      symbol: 'USDT',
      name: 'Tether USD',
      decimals: 18,
      imageUrl: null,
      pair: null,
      sources: ['BSC_RPC_ERC20'],
      fetchedAt: '2026-11-28T10:00:00Z',
    });

    const bscScreen = await renderWithProviders(<TokenDetailView />);
    await waitFor(() =>
      expect(bscScreen.getByTestId('token-detail-avatar-official-usdt-img').props.source).toBe(
        USDT_ICON_ASSET,
      ),
    );
    expect(bscScreen.queryByTestId('token-detail-avatar-fallback')).toBeNull();
    await bscScreen.unmount();

    (usePathname as jest.Mock).mockReturnValue(`/token/solana/${OFFICIAL_SOLANA_USDT_MINT}`);
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      chain: 'solana',
      address: OFFICIAL_SOLANA_USDT_MINT,
    });
    jest.spyOn(marketApi, 'resolveToken').mockResolvedValueOnce({
      chain: 'solana',
      address: OFFICIAL_SOLANA_USDT_MINT,
      symbol: 'USDT',
      name: 'Tether USD',
      decimals: 6,
      imageUrl: null,
      pair: null,
      sources: ['SOLANA_RPC'],
      fetchedAt: '2026-11-28T10:00:00Z',
    });

    const solScreen = await renderWithProviders(<TokenDetailView />);
    await waitFor(() =>
      expect(solScreen.getByTestId('token-detail-avatar-official-usdt-img').props.source).toBe(
        USDT_ICON_ASSET,
      ),
    );
    expect(solScreen.queryByTestId('token-detail-avatar-fallback')).toBeNull();
  });
});
