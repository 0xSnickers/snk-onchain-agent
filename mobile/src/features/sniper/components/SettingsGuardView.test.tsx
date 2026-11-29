import { fireEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { sniperApi } from '@/features/sniper/api/sniperApi';
import { walletApi } from '@/features/wallet/api/walletApi';
import { renderWithProviders } from '@/test/render';
import { SettingsGuardView } from './SettingsGuardView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
}));

describe('SettingsGuardView', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    (router.push as jest.Mock).mockClear();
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
  });

  it('renders safeguard controls and appearance preferences without radar execution matrix', async () => {
    const board = {
      chain: 'bsc' as const,
      coverage: 'BOUNDED_SAMPLE' as const,
      broadcast: false as const,
      registry: '0x60b9262456de011f7d15a54cdd8c48baaa8b022f',
      fetchedAt: '2026-11-26T00:00:00Z',
      controls: {
        armed: false,
        minProgress: 65,
        minAgentWallets: 115,
        maxUsd: 20,
        dailyUsdCap: 60,
      },
      targets: [],
      sources: [],
      refreshError: null,
    };
    jest.spyOn(sniperApi, 'board').mockResolvedValue(board);
    const saveSpy = jest.spyOn(sniperApi, 'saveControls').mockResolvedValue(board);

    const screen = await renderWithProviders(<SettingsGuardView />);
    await waitFor(() => expect(screen.getByText('风控与外观设置')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('保存并同步风控门槛')).toBeTruthy());

    expect(screen.queryByText('多钱包与狙击雷达')).toBeNull();
    expect(screen.queryByText('执行端矩阵')).toBeNull();
    expect(screen.queryByText('委托 Outbox')).toBeNull();
    expect(screen.queryByText(/WALLET_DELEGATED/)).toBeNull();
    expect(screen.getByText('主题 · 语言')).toBeTruthy();

    await fireEvent.press(screen.getByText('保存并同步风控门槛'));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));

    await fireEvent.press(screen.getByText('一键急停撤防'));
    await waitFor(() =>
      expect(saveSpy).toHaveBeenLastCalledWith(expect.objectContaining({ armed: false })),
    );

    await fireEvent.press(screen.getByText('雷达执行台'));
    expect(router.push).toHaveBeenCalledWith('/radar');
  });
});
