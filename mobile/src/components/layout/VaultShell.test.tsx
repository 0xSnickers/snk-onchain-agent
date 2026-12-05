import { Text } from 'react-native';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { router, usePathname } from 'expo-router';
import { CHAIN_ICON_ASSETS } from '@/components/ui/ChainIcon';
import {
  OFFICIAL_BSC_USDT_ADDRESS,
  OFFICIAL_SOLANA_USDT_MINT,
  USDT_ICON_ASSET,
} from '@/components/ui/UsdtIcon';
import { marketApi } from '@/features/market/api/marketApi';
import { QuickBuySheet } from '@/features/market/components/QuickBuySheet';
import { sniperApi } from '@/features/sniper/api/sniperApi';
import { SettingsGuardSheet } from '@/features/sniper/components/SettingsGuardSheet';
import { walletApi } from '@/features/wallet/api/walletApi';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { renderWithProviders } from '@/test/render';
import { resolveVaultNavState, VaultShell } from './VaultShell';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  usePathname: jest.fn(() => '/'),
}));

describe('VaultShell navigation semantics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    useWalletUiStore.setState({
      activeChain: 'bsc',
      quickBuyTarget: null,
      lastQuickBuyTarget: null,
      settingsSheetOpen: false,
      toastMessage: null,
    });
    jest.spyOn(walletApi, 'health').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      mode: 'local-wallet-companion',
    });
    jest.spyOn(walletApi, 'status').mockResolvedValue({
      status: 'UNCONNECTED',
      login: null,
    });
  });

  it('resolves root tabs and sub-pages accurately', () => {
    expect(resolveVaultNavState('/')).toEqual({ activeTab: 'wallet', isSubPage: false });
    expect(resolveVaultNavState('/market')).toEqual({ activeTab: 'market', isSubPage: false });
    expect(resolveVaultNavState('/scanner')).toEqual({ activeTab: 'scanner', isSubPage: false });
    expect(resolveVaultNavState('/activity')).toEqual({ activeTab: 'wallet', isSubPage: true });
    expect(resolveVaultNavState('/radar')).toEqual({ activeTab: 'radar', isSubPage: false });
    expect(resolveVaultNavState('/radar', 'radar')).toEqual({ activeTab: 'radar', isSubPage: false });
    expect(resolveVaultNavState('/settings')).toEqual({ activeTab: 'radar', isSubPage: false });
    expect(resolveVaultNavState('/watch')).toEqual({ activeTab: 'market', isSubPage: true });
    expect(resolveVaultNavState('/watch', 'market')).toEqual({ activeTab: 'market', isSubPage: true });
    expect(resolveVaultNavState('/send')).toEqual({ activeTab: 'wallet', isSubPage: true });
  });

  it('shows sub-page dot on market tab and unified single-chain dropdown for /watch', async () => {
    (usePathname as jest.Mock).mockReturnValue('/watch');
    const watchShell = await renderWithProviders(
      <VaultShell activeTab="market">
        <Text>Watch Child</Text>
      </VaultShell>,
    );
    expect(watchShell.getByTestId('vault-tab-market').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(watchShell.getByTestId('vault-tab-subpage-dot-market')).toBeTruthy();
    expect(watchShell.queryByTestId('vault-tab-active-bar-market')).toBeNull();
    expect(watchShell.getByTestId('chain-dropdown-trigger')).toBeTruthy();
    expect(watchShell.getByTestId('chain-dropdown-label').props.children).toBe('BSC');
    expect(watchShell.queryByTestId('chain-dropdown-menu')).toBeNull();
    expect(watchShell.queryByTestId('header-chain-icon-solana-img')).toBeNull();
    expect(watchShell.queryByTestId('header-chain-icon-bsc-img')).toBeNull();
    expect(watchShell.getByTestId('vault-header-brand-title-row').children).toHaveLength(1);
    await waitFor(() => expect(watchShell.getByText('BSC · 本机在线')).toBeTruthy());
  });

  it('renders single-chain dropdown (no dual pill) and preserves locale toggle on wallet root without brand status dot', async () => {
    (usePathname as jest.Mock).mockReturnValue('/');
    const walletShell = await renderWithProviders(
      <VaultShell activeTab="wallet">
        <Text>Wallet Child</Text>
      </VaultShell>,
    );
    expect(walletShell.getByTestId('vault-header-brand-title').props.children).toBe('AGENT WALLET');
    expect(walletShell.getByText('ON-CHAIN AGENT')).toBeTruthy();
    expect(walletShell.getByText('⚡', { includeHiddenElements: true })).toBeTruthy();
    expect(walletShell.getByTestId('vault-header-brand-title-row').children).toHaveLength(1);
    expect(walletShell.getByTestId('chain-dropdown-trigger')).toBeTruthy();
    expect(walletShell.getByTestId('chain-dropdown-status-dot')).toBeTruthy();
    expect(walletShell.getByTestId('chain-dropdown-label').props.children).toBe('BSC');
    expect(walletShell.queryByText(/BNB · SOL/)).toBeNull();
    expect(walletShell.queryByTestId('header-dual-primary-bsc-img')).toBeNull();
    expect(walletShell.queryByTestId('header-dual-secondary-solana-img')).toBeNull();
    expect(walletShell.getByText('EN')).toBeTruthy();
    expect(walletShell.getByLabelText('Binance Agentic Wallet 扫码授权')).toBeTruthy();
  });

  it('shows full active bar on radar root tab and opens settings sheet from top header button', async () => {
    (usePathname as jest.Mock).mockReturnValue('/radar');
    jest.spyOn(walletApi, 'agentConfig').mockResolvedValue({
      enabled: false,
      executionEnabled: false,
      autoFree: false,
      discoveryEnabled: false,
      socialEnabled: false,
      intervalMs: 1800000,
      rpcConfigured: true,
      maxGasWei: '1000000000000000',
    });
    jest.spyOn(sniperApi, 'board').mockResolvedValue({
      chain: 'bsc',
      coverage: 'BOUNDED_SAMPLE',
      broadcast: false,
      registry: '0x60b9262456de011f7d15a54cdd8c48baaa8b022f',
      fetchedAt: '2026-11-26T00:00:00Z',
      controls: { armed: false, minProgress: 65, minAgentWallets: 115, maxUsd: 20, dailyUsdCap: 60 },
      targets: [],
      sources: [],
      refreshError: null,
    });

    const radarShell = await renderWithProviders(
      <>
        <VaultShell activeTab="radar">
          <Text>Radar Root</Text>
        </VaultShell>
        <SettingsGuardSheet />
      </>,
    );
    expect(radarShell.getByTestId('vault-tab-radar').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(radarShell.getByTestId('vault-tab-active-bar-radar')).toBeTruthy();
    expect(radarShell.queryByTestId('vault-tab-subpage-dot-radar')).toBeNull();
    expect(radarShell.getByTestId('vault-tab-wallet')).toBeTruthy();
    expect(radarShell.getByTestId('vault-tab-market')).toBeTruthy();
    expect(radarShell.getByTestId('vault-fab-swap')).toBeTruthy();
    expect(radarShell.getByTestId('vault-tab-scanner')).toBeTruthy();
    expect(radarShell.getByText('扫链')).toBeTruthy();
    expect(radarShell.getByText('雷达')).toBeTruthy();

    await fireEvent.press(radarShell.getByTestId('vault-header-settings-btn'));
    await waitFor(() => expect(radarShell.getByTestId('settings-guard-sheet')).toBeTruthy());
    expect(radarShell.getByTestId('settings-sheet-title').props.children).toBe('风控与外观设置');

    await fireEvent.press(radarShell.getByTestId('settings-sheet-close'));
    expect(useWalletUiStore.getState().settingsSheetOpen).toBe(false);
  });

  it('opens QuickBuy sheet from center swap FAB with active-chain official USDT instead of lastQuickBuyTarget or trending MEME', async () => {
    (usePathname as jest.Mock).mockReturnValue('/send');
    jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: '0x1111111111111111111111111111111111111111',
      scope: 'EVM:0x1111111111111111111111111111111111111111',
      chainId: '56',
      source: 'BSC_RPC',
      fetchedAt: '2026-11-27T07:00:00Z',
      bnbPriceUsd: '600',
      solPriceUsd: null,
      holdersSnapshot: null,
      failures: [],
      assets: [],
    });
    const trendingSpy = jest.spyOn(marketApi, 'trendingTokens');
    useWalletUiStore.setState({
      activeChain: 'bsc',
      lastQuickBuyTarget: {
        symbol: 'REAL',
        name: 'Real Market Token',
        address: '0x3333333333333333333333333333333333333333',
        chain: 'bsc',
        priceUsd: '0.025',
        changePercent: 8.4,
        volumeUsd: 120000,
        imageUrl: null,
      },
    });

    const screen = await renderWithProviders(
      <>
        <VaultShell activeTab="wallet">
          <Text>Send Child</Text>
        </VaultShell>
        <QuickBuySheet />
      </>,
    );

    expect(screen.getByTestId('vault-tab-wallet')).toBeTruthy();
    expect(screen.getByTestId('vault-tab-market')).toBeTruthy();
    expect(screen.getByTestId('vault-fab-swap')).toBeTruthy();
    expect(screen.getByTestId('vault-tab-scanner')).toBeTruthy();
    expect(screen.getByTestId('vault-tab-radar')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('vault-fab-swap'));
    await waitFor(() => expect(screen.getByText('确认兑换')).toBeTruthy());

    expect(trendingSpy).not.toHaveBeenCalled();
    expect(screen.getByText('确认兑换 (0 BNB)')).toBeTruthy();
    expect(screen.queryByText(/快速购买预演/)).toBeNull();
    expect(screen.queryByText(/生成购买意图/)).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    expect(useWalletUiStore.getState().quickBuyTarget?.symbol).toBe('USDT');
    expect(useWalletUiStore.getState().quickBuyTarget?.address).toBe(OFFICIAL_BSC_USDT_ADDRESS);
    expect(screen.getByTestId('quickbuy-pay-icon-bnb-img').props.source).toBe(
      CHAIN_ICON_ASSETS.bsc,
    );
    expect(screen.getByTestId('quickbuy-receive-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );
    expect(screen.getByTestId('quickbuy-target-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );

    // Closing and reopening after switching chain to Solana opens SOL -> Solana official USDT
    await fireEvent.press(screen.getByLabelText('close-quick-buy'));
    expect(useWalletUiStore.getState().quickBuyTarget).toBeNull();

    useWalletUiStore.setState({ activeChain: 'solana' });
    await fireEvent.press(screen.getByTestId('vault-fab-swap'));
    await waitFor(() => expect(screen.getByText('确认兑换 (0 SOL)')).toBeTruthy());
    expect(useWalletUiStore.getState().quickBuyTarget?.symbol).toBe('USDT');
    expect(useWalletUiStore.getState().quickBuyTarget?.chain).toBe('solana');
    expect(useWalletUiStore.getState().quickBuyTarget?.address).toBe(OFFICIAL_SOLANA_USDT_MINT);
    expect(screen.getByTestId('quickbuy-pay-icon-sol-img').props.source).toBe(
      CHAIN_ICON_ASSETS.solana,
    );
    expect(screen.getByTestId('quickbuy-receive-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );
    expect(trendingSpy).not.toHaveBeenCalled();
  });
});
