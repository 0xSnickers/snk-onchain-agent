import { fireEvent, waitFor } from '@testing-library/react-native';
import { router, useNavigation } from 'expo-router';
import type { SniperBoard, WalletStatus } from '@snk/contracts';
import { sniperApi } from '@/features/sniper/api/sniperApi';
import { walletApi } from '@/features/wallet/api/walletApi';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { renderWithProviders } from '@/test/render';
import { RadarConsoleView } from './RadarConsoleView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) },
  useNavigation: jest.fn(() => ({
    getState: jest.fn(() => ({ index: 0, routes: [{ name: 'radar' }] })),
  })),
}));

const BSC_ADDR = '0x111122223333444455556666777788889999aaaa';
const SOL_ADDR = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

const BASE_BOARD: SniperBoard = {
  chain: 'bsc',
  coverage: 'BOUNDED_SAMPLE',
  broadcast: false,
  registry: '0x60b9262456de011f7d15a54cdd8c48baaa8b022f',
  fetchedAt: '2026-11-28T00:00:00Z',
  controls: {
    armed: false,
    minProgress: 65,
    minAgentWallets: 115,
    maxUsd: 20,
    dailyUsdCap: 60,
  },
  targets: [
    {
      id: 'target-1',
      chainId: '56',
      contractAddress: '0x4444444444444444444444444444444444444444',
      symbol: 'AGNT',
      name: 'Agent Token',
      source: 'FOUR_EXCLUSIVE',
      stage: 'FINALIZING',
      kind: 'PAID',
      status: 'THRESHOLD',
      progress: 68,
      holders: 210,
      agentWallets: 120,
      reasons: ['progress>=65'],
      signals: {
        exclusiveTemplate: true,
        bytecodeHasRegistry: true,
        feeWei: '1000000000000000',
        hasWalletCap: true,
        hasTxCap: true,
        drained: false,
        pooled: false,
        ageMs: 60000,
      },
      imageUrl: null,
      platform: 'four',
      url: 'https://dexscreener.com/bsc/0x4444444444444444444444444444444444444444',
      armedAt: null,
      preview: null,
      discoveredAt: '2026-11-28T00:00:00Z',
      updatedAt: '2026-11-28T00:00:00Z',
    },
  ],
  sources: [],
  refreshError: null,
};

function mockRadarData(status: WalletStatus = { status: 'UNCONNECTED', login: null }) {
  jest.spyOn(walletApi, 'status').mockResolvedValue(status);
  jest.spyOn(sniperApi, 'board').mockResolvedValue(BASE_BOARD);
}

describe('RadarConsoleView', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    (router.push as jest.Mock).mockClear();
    (router.replace as jest.Mock).mockClear();
    (router.back as jest.Mock).mockClear();
    (router.canGoBack as jest.Mock).mockReturnValue(false);
    (useNavigation as jest.Mock).mockReturnValue({
      getState: jest.fn(() => ({ index: 0, routes: [{ name: 'radar' }] })),
    });
  });

  it('never fetches or renders w1/w2/w3 delegation executors and fails closed when UNCONNECTED', async () => {
    mockRadarData({ status: 'UNCONNECTED', login: null });
    const sessionsSpy = jest.spyOn(sniperApi, 'sessions');
    const armSpy = jest.spyOn(sniperApi, 'armTarget');

    const screen = await renderWithProviders(<RadarConsoleView />);
    await waitFor(() => expect(screen.getByTestId('radar-wallet-unconnected')).toBeTruthy());

    expect(sessionsSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/\bw1\b/i)).toBeNull();
    expect(screen.queryByText(/\bw2\b/i)).toBeNull();
    expect(screen.queryByText(/\bw3\b/i)).toBeNull();
    expect(screen.queryByText('设为默认')).toBeNull();
    expect(screen.queryByText('暂停队列')).toBeNull();
    expect(screen.queryByText('恢复队列')).toBeNull();
    expect(screen.queryByText('执行端矩阵')).toBeNull();

    expect(screen.getByText('链上 · 执行台')).toBeTruthy();
    expect(screen.getByText('狙击目标')).toBeTruthy();
    expect(screen.queryByText('保存并同步风控门槛')).toBeNull();

    await fireEvent.press(screen.getByTestId('radar-connect-cta'));
    expect(router.push).toHaveBeenCalledWith('/connect');

    // Sniper tab fails closed on arming while wallet is unconnected
    await fireEvent.press(screen.getByTestId('radar-tab-sniper'));
    await waitFor(() => expect(screen.getByTestId('radar-sniper-failclosed')).toBeTruthy());
    const armBtn = screen.getByTestId('radar-target-action-target-1');
    expect(armBtn).toBeDisabled();
    await fireEvent.press(armBtn);
    expect(armSpy).not.toHaveBeenCalled();

    useWalletUiStore.setState({ settingsSheetOpen: false });
    await fireEvent.press(screen.getByText('前往风控设置'));
    expect(useWalletUiStore.getState().settingsSheetOpen).toBe(true);

    await fireEvent.press(screen.getByText('链上'));
    expect(router.push).toHaveBeenCalledWith('/market');

    await fireEvent.press(screen.getByLabelText('链上'));
    expect(router.replace).toHaveBeenCalledWith('/market');
    expect(router.back).not.toHaveBeenCalled();
  });

  it('displays only real status.addresses when CONNECTED and allows sniper target arming', async () => {
    mockRadarData({
      status: 'CONNECTED',
      login: null,
      addresses: [
        { binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR },
        { binanceChainId: 'CT_501', chainName: 'Solana', address: SOL_ADDR },
      ],
    });
    const sessionsSpy = jest.spyOn(sniperApi, 'sessions');
    const armSpy = jest.spyOn(sniperApi, 'armTarget').mockResolvedValue({
      ...BASE_BOARD.targets[0]!,
      status: 'ARMED',
    });

    const screen = await renderWithProviders(<RadarConsoleView />);
    await waitFor(() => expect(screen.getByTestId('radar-connected-addresses')).toBeTruthy());

    expect(sessionsSpy).not.toHaveBeenCalled();
    expect(screen.getByText(BSC_ADDR)).toBeTruthy();
    expect(screen.getByText(SOL_ADDR)).toBeTruthy();
    expect(screen.queryByText(/\bw1\b/i)).toBeNull();
    expect(screen.queryByText('设为默认')).toBeNull();

    await fireEvent.press(screen.getByTestId('radar-tab-sniper'));
    await waitFor(() => expect(screen.getByTestId('radar-target-action-target-1')).toBeTruthy());
    expect(screen.queryByTestId('radar-sniper-failclosed')).toBeNull();
    await fireEvent.press(screen.getByTestId('radar-target-action-target-1'));
    await waitFor(() => expect(armSpy).toHaveBeenCalledWith('target-1'));
  });

  it('routes back to /market instead of wallet sub-pages even when history canGoBack is true', async () => {
    mockRadarData();
    (router.canGoBack as jest.Mock).mockReturnValue(true);
    (useNavigation as jest.Mock).mockReturnValue({
      getState: jest.fn(() => ({
        index: 1,
        routes: [{ name: 'connect' }, { name: 'radar' }],
      })),
    });

    const screen = await renderWithProviders(<RadarConsoleView />);
    await waitFor(() => expect(screen.getByTestId('radar-wallet-unconnected')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('链上'));
    expect(router.replace).toHaveBeenCalledWith('/market');
    expect(router.back).not.toHaveBeenCalled();
  });

  it('uses router.back() only when previous history entry is already an onchain (/market) route', async () => {
    mockRadarData();
    (router.canGoBack as jest.Mock).mockReturnValue(true);
    (useNavigation as jest.Mock).mockReturnValue({
      getState: jest.fn(() => ({
        index: 1,
        routes: [{ name: 'market' }, { name: 'radar' }],
      })),
    });

    const screen = await renderWithProviders(<RadarConsoleView />);
    await waitFor(() => expect(screen.getByTestId('radar-wallet-unconnected')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('链上'));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });
});
