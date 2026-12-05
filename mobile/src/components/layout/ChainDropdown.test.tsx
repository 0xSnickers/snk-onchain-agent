import { Text } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { usePathname } from 'expo-router';
import { activityApi } from '@/features/activity/api/activityApi';
import { ActivityLogView } from '@/features/activity/components/ActivityLogView';
import { walletApi } from '@/features/wallet/api/walletApi';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { renderWithProviders } from '@/test/render';
import { VaultShell } from './VaultShell';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  usePathname: jest.fn(() => '/'),
}));

const ROUTES_WITH_HEADER = [
  '/',
  '/market',
  '/watch',
  '/send',
  '/receive',
  '/activity',
  '/scanner',
  '/radar',
  '/settings',
  '/connect',
  '/token/bsc/0x55d398326f99059fF775485246999027B3197955',
] as const;

describe('Top-bar single-chain dropdown across VaultHeader pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    useWalletUiStore.setState({
      activeChain: 'bsc',
      quickBuyTarget: null,
      lastQuickBuyTarget: null,
      toastMessage: null,
    });
    jest.spyOn(walletApi, 'health').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      mode: 'local-wallet-companion',
    });
  });

  it.each(ROUTES_WITH_HEADER)(
    'renders collapsed single-chain dropdown and opens Solana/BSC menu on %s',
    async (route) => {
      (usePathname as jest.Mock).mockReturnValue(route);
      useWalletUiStore.setState({ activeChain: 'bsc' });

      const screen = await renderWithProviders(
        <VaultShell>
          <Text>Route {route}</Text>
        </VaultShell>,
      );

      // Collapsed: shows only current chain (BSC), never Solana option, dual chip, segmented pills, ETH, or SoLana typo
      const trigger = screen.getByTestId('chain-dropdown-trigger');
      expect(trigger).toBeTruthy();
      expect(trigger.props.accessibilityState).toEqual({ expanded: false });
      expect(screen.getByTestId('chain-dropdown-status-dot')).toBeTruthy();
      expect(screen.getByTestId('chain-dropdown-label').props.children).toBe('BSC');
      expect(screen.queryByTestId('chain-dropdown-menu')).toBeNull();
      expect(screen.queryByTestId('chain-dropdown-option-solana')).toBeNull();
      expect(screen.queryByTestId('chain-dropdown-option-bsc')).toBeNull();
      expect(screen.queryByTestId('header-chain-icon-solana-img')).toBeNull();
      expect(screen.queryByTestId('header-chain-icon-bsc-img')).toBeNull();
      expect(screen.queryByText(/BNB · SOL/)).toBeNull();
      expect(screen.queryByText(/SoLana/)).toBeNull();
      expect(screen.queryByText(/\bETH\b/)).toBeNull();

      // Open dropdown: shows Solana and BSC options with official ChainIcon images and expanded=true
      await fireEvent.press(trigger);
      expect(screen.getByTestId('chain-dropdown-trigger').props.accessibilityState).toEqual({
        expanded: true,
      });
      expect(screen.getByTestId('chain-dropdown-menu')).toBeTruthy();
      expect(screen.getByTestId('chain-dropdown-option-label-solana').props.children).toBe('Solana');
      expect(screen.getByTestId('chain-dropdown-option-label-bsc').props.children).toBe('BSC');
      expect(screen.getByTestId('chain-dropdown-option-icon-solana-img')).toBeTruthy();
      expect(screen.getByTestId('chain-dropdown-option-icon-bsc-img')).toBeTruthy();
      expect(screen.queryByText(/SoLana/)).toBeNull();
      expect(screen.queryByText(/\bETH\b/)).toBeNull();

      // Select Solana: updates store activeChain, closes menu, updates collapsed label and expanded=false
      await fireEvent.press(screen.getByTestId('chain-dropdown-option-solana'));
      expect(useWalletUiStore.getState().activeChain).toBe('solana');
      expect(screen.queryByTestId('chain-dropdown-menu')).toBeNull();
      expect(screen.getByTestId('chain-dropdown-trigger').props.accessibilityState).toEqual({
        expanded: false,
      });
      expect(screen.getByTestId('chain-dropdown-label').props.children).toBe('Solana');
    },
  );

  it('does not render segmented SOL/BSC pills in /market header and closes menu on backdrop press', async () => {
    (usePathname as jest.Mock).mockReturnValue('/market');
    useWalletUiStore.setState({ activeChain: 'solana' });

    const screen = await renderWithProviders(
      <VaultShell activeTab="market">
        <Text>Market Child</Text>
      </VaultShell>,
    );

    expect(screen.getByTestId('chain-dropdown-label').props.children).toBe('Solana');
    expect(screen.queryByText('SOL')).toBeNull();
    expect(screen.queryByText('BSC')).toBeNull();

    await fireEvent.press(screen.getByTestId('chain-dropdown-trigger'));
    expect(screen.getByTestId('chain-dropdown-menu')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('chain-dropdown-backdrop'));
    expect(screen.queryByTestId('chain-dropdown-menu')).toBeNull();
    expect(useWalletUiStore.getState().activeChain).toBe('solana');
  });

  it('uses top-bar chain dropdown as the sole network switcher on /activity and filters wallet ledger without hiding Agent runs', async () => {
    (usePathname as jest.Mock).mockReturnValue('/activity');
    useWalletUiStore.setState({ activeChain: 'bsc' });
    jest.spyOn(walletApi, 'status').mockResolvedValue({
      status: 'CONNECTED',
      login: null,
      addresses: [
        {
          binanceChainId: '56',
          chainName: 'BNB Smart Chain',
          address: '0x1111111111111111111111111111111111111111',
        },
        {
          binanceChainId: 'CT_501',
          chainName: 'Solana',
          address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        },
      ],
    });
    jest.spyOn(activityApi, 'listActivity').mockResolvedValue({
      walletScope: 'EVM:0x1111111111111111111111111111111111111111',
      walletAddress: '0x1111111111111111111111111111111111111111',
      source: 'GROK_BOT_LEDGER',
      items: [
        {
          id: 'tx-bsc-1',
          walletAddress: '0x1111111111111111111111111111111111111111',
          chainId: '56',
          txHash: '0xaaaa111122223333444455556666777788889999aaaa11112222333344445555',
          type: 'MINT',
          providerType: 'DELEGATED',
          status: 'SUCCESS',
          txTime: '2026-11-27T08:00:00Z',
          fetchedAt: '2026-11-27T08:00:05Z',
          source: 'GROK_BOT_LEDGER',
          networkFee: { symbol: 'BNB', tokenAddress: '', rawAmount: '0', decimals: 18 },
          movements: [],
          runIds: [],
        },
      ],
      nextCursor: null,
    });
    jest.spyOn(activityApi, 'listRuns').mockResolvedValue({
      walletScope: 'EVM:0x1111111111111111111111111111111111111111',
      items: [
        {
          id: 'run-1',
          walletScope: 'EVM:0x1111111111111111111111111111111111111111',
          candidateId: null,
          kind: 'FREE_MINT',
          trigger: 'WEBHOOK',
          status: 'SUCCEEDED',
          summary: 'Imported Grok Bot free mint ledger',
          errorCode: null,
          errorMessage: null,
          startedAt: '2026-11-27T08:01:00Z',
          finishedAt: '2026-11-27T08:01:02Z',
        },
      ],
      nextCursor: null,
    });

    const screen = await renderWithProviders(
      <VaultShell activeTab="wallet">
        <ActivityLogView />
      </VaultShell>,
    );

    await waitFor(() => expect(screen.getByText('MINT')).toBeTruthy());
    expect(screen.queryByTestId('activity-chain-filter-bar')).toBeNull();
    expect(screen.queryByTestId('activity-chain-runs-hint')).toBeNull();
    expect(screen.getByTestId('activity-source-filter-bar')).toBeTruthy();
    expect(screen.getByText('FREE_MINT')).toBeTruthy();

    // Switching top-bar chain dropdown to Solana filters wallet ledger to Solana while keeping Agent runs visible
    await fireEvent.press(screen.getByTestId('chain-dropdown-trigger'));
    await act(async () => {
      await fireEvent.press(screen.getByTestId('chain-dropdown-option-solana'));
    });
    expect(useWalletUiStore.getState().activeChain).toBe('solana');
    expect(screen.getByTestId('chain-dropdown-label').props.children).toBe('Solana');
    await waitFor(() => {
      expect(screen.queryByTestId('activity-page-loading')).toBeNull();
      expect(screen.queryByText('MINT')).toBeNull();
      expect(screen.getByText('FREE_MINT')).toBeTruthy();
    });
  });
});
