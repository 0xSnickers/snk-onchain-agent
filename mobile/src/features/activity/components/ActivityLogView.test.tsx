import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { AgentRun, WalletActivity, WalletStatus } from '@snk/contracts';
import { AppApiError } from '@/core/http/apiError';
import { walletApi, walletKeys } from '@/features/wallet';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { renderWithProviders } from '@/test/render';
import { activityApi } from '../api/activityApi';
import { ActivityLogView } from './ActivityLogView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
}));

const BSC_ADDR = '0x1111111111111111111111111111111111111111';
const BSC_ADDR_ALT = '0x2222222222222222222222222222222222222222';
const SOL_ADDR = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const WALLET_SCOPE = `EVM:${BSC_ADDR}`;
const WALLET_SCOPE_ALT = `EVM:${BSC_ADDR_ALT}`;
const SOL_WALLET_SCOPE = `SOLANA:${SOL_ADDR}`;

const CONNECTED_STATUS: WalletStatus = {
  status: 'CONNECTED',
  login: null,
  addresses: [
    { binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR },
    { binanceChainId: 'CT_501', chainName: 'Solana', address: SOL_ADDR },
  ],
};

const BSC_TX: WalletActivity = {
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
  networkFee: {
    symbol: 'BNB',
    tokenAddress: '',
    rawAmount: '0',
    decimals: 18,
  },
  movements: [],
  runIds: [],
};

const SOLANA_TX: WalletActivity = {
  id: 'tx-sol-1',
  walletAddress: 'So11111111111111111111111111111111111111112',
  chainId: 'solana',
  txHash: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
  type: 'TRADE',
  providerType: 'DELEGATED',
  status: 'SUCCESS',
  txTime: '2026-11-27T08:05:00Z',
  fetchedAt: '2026-11-27T08:05:05Z',
  source: 'GROK_BOT_LEDGER',
  networkFee: {
    symbol: 'SOL',
    tokenAddress: '',
    rawAmount: '5000',
    decimals: 9,
  },
  movements: [],
  runIds: [],
};

const SAMPLE_RUN: AgentRun = {
  id: 'run-1',
  walletScope: WALLET_SCOPE,
  candidateId: null,
  kind: 'FREE_MINT',
  trigger: 'WEBHOOK',
  status: 'SUCCEEDED',
  summary: 'Imported Grok Bot free mint ledger',
  errorCode: null,
  errorMessage: null,
  startedAt: '2026-11-27T08:01:00Z',
  finishedAt: '2026-11-27T08:01:02Z',
};

describe('ActivityLogView top-bar activeChain filtering and wallet status scope binding', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    (router.push as jest.Mock).mockClear();
    useWalletUiStore.setState({
      activeChain: 'bsc',
      selectedWalletScope: undefined,
      toastMessage: null,
    });
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    jest.spyOn(activityApi, 'listActivity').mockResolvedValue({
      walletScope: WALLET_SCOPE,
      walletAddress: BSC_TX.walletAddress,
      source: 'GROK_BOT_LEDGER',
      items: [BSC_TX],
      nextCursor: null,
    });
    jest.spyOn(activityApi, 'listRuns').mockResolvedValue({
      walletScope: WALLET_SCOPE,
      items: [SAMPLE_RUN],
      nextCursor: null,
    });
  });

  it('removes in-page network switcher, filters wallet items by activeChain, and keeps chainless AgentRuns visible', async () => {
    const screen = await renderWithProviders(<ActivityLogView />);
    await waitFor(() => expect(screen.getByText('MINT')).toBeTruthy());

    // In-page network switch bar and All Chains hint must not exist
    expect(screen.queryByTestId('activity-chain-filter-bar')).toBeNull();
    expect(screen.queryByTestId('activity-chain-filter-all')).toBeNull();
    expect(screen.queryByTestId('activity-chain-runs-hint')).toBeNull();
    expect(screen.queryByText(/仅在「全部网络」下/)).toBeNull();

    // Under BSC activeChain: BSC wallet tx and chainless AgentRun are both shown
    expect(screen.getByText('FREE_MINT')).toBeTruthy();
    expect(screen.getByTestId('activity-metric-tx').props.children).toBe('1');
    expect(screen.getByTestId('activity-metric-runs').props.children).toBe('1');

    // Switching top-bar activeChain to Solana filters out BSC wallet tx while keeping AgentRun visible
    await act(async () => {
      useWalletUiStore.getState().setActiveChain('solana');
    });
    await waitFor(() => {
      expect(screen.queryByTestId('activity-page-loading')).toBeNull();
      expect(screen.queryByText('MINT')).toBeNull();
      expect(screen.getByText('FREE_MINT')).toBeTruthy();
    });
    expect(screen.getByTestId('activity-metric-tx').props.children).toBe('0');
    expect(screen.getByTestId('activity-metric-runs').props.children).toBe('1');

    // Source tab: Wallet Ledger on Solana shows honest empty state for current network
    await fireEvent.press(screen.getByTestId('activity-source-tab-wallet'));
    expect(screen.queryByText('FREE_MINT')).toBeNull();
    expect(screen.getByText('当前网络下暂无已入库钱包流水')).toBeTruthy();
    expect(screen.getByTestId('activity-metric-tx').props.children).toBe('0');
    expect(screen.getByTestId('activity-metric-runs').props.children).toBe('—');

    // Source tab: Agent Runs remains accessible regardless of activeChain
    await fireEvent.press(screen.getByTestId('activity-source-tab-runs'));
    expect(screen.getByText('FREE_MINT')).toBeTruthy();
    expect(screen.getByTestId('activity-metric-tx').props.children).toBe('—');
    expect(screen.getByTestId('activity-metric-runs').props.children).toBe('1');

    // Fabricated Stitch audit rows must never exist
    expect(screen.queryByText(/AI 套利兑换/)).toBeNull();
    expect(screen.queryByText(/PancakeSwap 授权/)).toBeNull();
    expect(screen.queryByText(/Venus 质押借贷/)).toBeNull();
    expect(screen.queryByText(/Binance Pay/)).toBeNull();
  });

  it('shows matching chain transactions and preserves type filtering', async () => {
    const listSpy = jest.spyOn(activityApi, 'listActivity').mockResolvedValue({
      walletScope: WALLET_SCOPE,
      walletAddress: BSC_TX.walletAddress,
      source: 'GROK_BOT_LEDGER',
      items: [BSC_TX, SOLANA_TX],
      nextCursor: null,
    });

    const screen = await renderWithProviders(<ActivityLogView />);
    await waitFor(() => expect(screen.getByText('MINT')).toBeTruthy());
    expect(screen.queryByText('TRADE')).toBeNull();

    // Switch to Solana -> only Solana tx shows
    await act(async () => {
      useWalletUiStore.getState().setActiveChain('solana');
    });
    await waitFor(() => expect(screen.getByText('TRADE')).toBeTruthy());
    expect(screen.queryByText('MINT')).toBeNull();

    // Open type filter pills and select TRADE
    await fireEvent.press(screen.getByLabelText('toggle-type-filters'));
    await fireEvent.press(screen.getByTestId('activity-type-filter-TRADE'));
    await waitFor(() => expect(listSpy).toHaveBeenCalledWith('TRADE', SOL_WALLET_SCOPE));
  });

  it('does not request activity or runs when UNCONNECTED and never falls back to selectedWalletScope or ledger scope', async () => {
    useWalletUiStore.setState({
      activeChain: 'bsc',
      selectedWalletScope: 'EVM:0xe119136669ebbcfee2e7192176f15771f0eb5df0',
    });
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    const listSpy = jest.spyOn(activityApi, 'listActivity');
    const runsSpy = jest.spyOn(activityApi, 'listRuns');

    const screen = await renderWithProviders(<ActivityLogView />);
    await waitFor(() => expect(screen.getByTestId('activity-unconnected-card')).toBeTruthy());

    expect(listSpy).not.toHaveBeenCalled();
    expect(runsSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('activity-metric-tx').props.children).toBe('—');
    expect(screen.getByTestId('activity-metric-runs').props.children).toBe('—');
    expect(screen.queryByTestId('activity-chain-filter-bar')).toBeNull();

    await fireEvent.press(screen.getByTestId('activity-connect-cta'));
    expect(router.push).toHaveBeenCalledWith('/connect');
  });

  it('binds activity and runs requests to the active connected wallet scope and updates when switching wallets', async () => {
    const statusSpy = jest
      .spyOn(walletApi, 'status')
      .mockResolvedValueOnce(CONNECTED_STATUS)
      .mockResolvedValueOnce({
        status: 'CONNECTED',
        login: null,
        addresses: [
          { binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR_ALT },
        ],
      });
    const listSpy = jest.spyOn(activityApi, 'listActivity').mockImplementation(async (_type, scope) => ({
      walletScope: scope ?? '',
      walletAddress: scope === WALLET_SCOPE_ALT ? BSC_ADDR_ALT : BSC_ADDR,
      source: 'GROK_BOT_LEDGER',
      items: scope === WALLET_SCOPE_ALT ? [{ ...BSC_TX, id: 'tx-bsc-alt', type: 'TRANSFER' }] : [BSC_TX],
      nextCursor: null,
    }));
    const runsSpy = jest.spyOn(activityApi, 'listRuns').mockImplementation(async (scope) => ({
      walletScope: scope ?? '',
      items: [{ ...SAMPLE_RUN, id: `run-${scope ?? 'none'}`, walletScope: scope ?? '' }],
      nextCursor: null,
    }));

    const screen = await renderWithProviders(<ActivityLogView />);
    await waitFor(() => expect(screen.getByText('MINT')).toBeTruthy());
    expect(listSpy).toHaveBeenCalledWith('ALL', WALLET_SCOPE);
    expect(runsSpy).toHaveBeenCalledWith(WALLET_SCOPE);

    await act(async () => {
      await screen.queryClient.refetchQueries({ queryKey: walletKeys.status() });
    });

    await waitFor(() => expect(screen.getByText('TRANSFER')).toBeTruthy());
    expect(statusSpy).toHaveBeenCalledTimes(2);
    expect(listSpy).toHaveBeenCalledWith('ALL', WALLET_SCOPE_ALT);
    expect(runsSpy).toHaveBeenCalledWith(WALLET_SCOPE_ALT);
    expect(screen.queryByText('MINT')).toBeNull();
  });

  it('renders ErrorPanel with em-dash metrics and retry when wallet status fails without requesting activity/runs or showing empty state', async () => {
    const statusSpy = jest
      .spyOn(walletApi, 'status')
      .mockRejectedValueOnce(
        new AppApiError('Wallet bridge unavailable', {
          code: 'WALLET_STATUS_ERROR',
          status: 503,
        }),
      )
      .mockResolvedValueOnce(CONNECTED_STATUS);
    const listSpy = jest.spyOn(activityApi, 'listActivity');
    const runsSpy = jest.spyOn(activityApi, 'listRuns');

    const screen = await renderWithProviders(<ActivityLogView />);
    await waitFor(() => expect(screen.getByText('WALLET_STATUS_ERROR')).toBeTruthy());

    expect(screen.getByText('Wallet bridge unavailable')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
    expect(screen.getByTestId('activity-metric-tx').props.children).toBe('—');
    expect(screen.getByTestId('activity-metric-runs').props.children).toBe('—');
    expect(screen.queryByText('当前筛选条件下暂无真实流水或运行记录')).toBeNull();
    expect(screen.queryByText('当前网络下暂无已入库钱包流水')).toBeNull();
    expect(listSpy).not.toHaveBeenCalled();
    expect(runsSpy).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(screen.getByText('MINT')).toBeTruthy());
    expect(statusSpy).toHaveBeenCalledTimes(2);
  });

  it('shows missing-chain-address state with em-dash metrics when connected wallet has no address for activeChain', async () => {
    useWalletUiStore.setState({ activeChain: 'solana' });
    jest.spyOn(walletApi, 'status').mockResolvedValue({
      status: 'CONNECTED',
      login: null,
      addresses: [
        { binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR },
      ],
    });
    const listSpy = jest.spyOn(activityApi, 'listActivity');
    const runsSpy = jest.spyOn(activityApi, 'listRuns');

    const screen = await renderWithProviders(<ActivityLogView />);
    await waitFor(() =>
      expect(
        screen.getByText('钱包已连接，但 wallet status 暂未返回当前网络（Solana）的地址。'),
      ).toBeTruthy(),
    );

    expect(screen.getByTestId('activity-metric-tx').props.children).toBe('—');
    expect(screen.getByTestId('activity-metric-runs').props.children).toBe('—');
    expect(screen.queryByTestId('activity-unconnected-card')).toBeNull();
    expect(screen.queryByText('当前筛选条件下暂无真实流水或运行记录')).toBeNull();
    expect(listSpy).not.toHaveBeenCalled();
    expect(runsSpy).not.toHaveBeenCalled();
  });

  it('renders ErrorPanel and em-dash tx metric when listActivity fails and never masks failure with empty list', async () => {
    const listSpy = jest
      .spyOn(activityApi, 'listActivity')
      .mockRejectedValueOnce(
        new AppApiError('Ledger database read failed', {
          code: 'ACTIVITY_FETCH_FAILED',
          status: 500,
        }),
      )
      .mockResolvedValueOnce({
        walletScope: WALLET_SCOPE,
        walletAddress: BSC_TX.walletAddress,
        source: 'GROK_BOT_LEDGER',
        items: [BSC_TX],
        nextCursor: null,
      });
    jest.spyOn(activityApi, 'listRuns').mockResolvedValue({
      walletScope: WALLET_SCOPE,
      items: [],
      nextCursor: null,
    });

    const screen = await renderWithProviders(<ActivityLogView />);
    await waitFor(() => expect(screen.getByText('ACTIVITY_FETCH_FAILED')).toBeTruthy());

    expect(screen.getByText('Ledger database read failed')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
    expect(screen.getByTestId('activity-metric-tx').props.children).toBe('—');
    expect(screen.getByTestId('activity-metric-runs').props.children).toBe('0');
    expect(screen.queryByText('当前筛选条件下暂无真实流水或运行记录')).toBeNull();
    expect(screen.queryByText('当前网络下暂无已入库钱包流水')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(screen.getByText('MINT')).toBeTruthy());
    expect(listSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('activity-metric-tx').props.children).toBe('1');
  });

  it('renders ErrorPanel and em-dash runs metric when listRuns fails and never masks failure with empty list', async () => {
    jest.spyOn(activityApi, 'listActivity').mockResolvedValue({
      walletScope: WALLET_SCOPE,
      walletAddress: BSC_TX.walletAddress,
      source: 'GROK_BOT_LEDGER',
      items: [],
      nextCursor: null,
    });
    const runsSpy = jest
      .spyOn(activityApi, 'listRuns')
      .mockRejectedValueOnce(
        new AppApiError('Agent runs service timeout', {
          code: 'RUNS_FETCH_FAILED',
          status: 504,
        }),
      )
      .mockResolvedValueOnce({
        walletScope: WALLET_SCOPE,
        items: [SAMPLE_RUN],
        nextCursor: null,
      });

    const screen = await renderWithProviders(<ActivityLogView />);
    await waitFor(() => expect(screen.getByText('RUNS_FETCH_FAILED')).toBeTruthy());

    expect(screen.getByText('Agent runs service timeout')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
    expect(screen.getByTestId('activity-metric-tx').props.children).toBe('0');
    expect(screen.getByTestId('activity-metric-runs').props.children).toBe('—');
    expect(screen.queryByText('当前筛选条件下暂无真实流水或运行记录')).toBeNull();
    expect(screen.queryByText('当前网络下暂无已入库钱包流水')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(screen.getByText('FREE_MINT')).toBeTruthy());
    expect(runsSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('activity-metric-runs').props.children).toBe('1');
  });
});
