import { fireEvent, waitFor } from '@testing-library/react-native';
import { router, useNavigation } from 'expo-router';
import type { ActiveWatchChain, WatchActivityList } from '@snk/contracts';
import { AppApiError } from '@/core/http/apiError';
import { useWalletUiStore } from '@/features/wallet';
import { renderWithProviders } from '@/test/render';
import * as platform from '@/utils/platform';
import { watchApi } from '../api/watchApi';
import {
  isValidEvmAddress,
  isValidSolanaAddress,
  validateWatchAddress,
  validateWatchMetadata,
} from '../utils/watchAddress';
import { WatchConsoleView } from './WatchConsoleView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) },
  useLocalSearchParams: jest.fn(() => ({})),
  useNavigation: jest.fn(() => ({
    getState: jest.fn(() => ({ index: 0, routes: [{ name: 'watch' }] })),
  })),
}));

const VALID_EVM = '0x1111111111111111111111111111111111111111';
const VALID_SOL = '11111111111111111111111111111111';

function makeActivityResponse(
  chain: ActiveWatchChain,
  overrides: Partial<WatchActivityList> = {},
): WatchActivityList {
  return {
    chain,
    walletId: null,
    direction: 'ALL',
    items: [],
    nextCursor: null,
    limit: 20,
    state: 'NO_WALLETS',
    source: 'CHAIN_RPC',
    fetchedAt: null,
    collection: [],
    coverage:
      chain === 'solana'
        ? 'SOLANA_LATEST_10_THEN_INCREMENTAL'
        : 'BSC_RECENT_100_BLOCKS_THEN_INCREMENTAL_ERC20',
    ...overrides,
  };
}

describe('watchAddress validation', () => {
  it('validates EVM and Solana 32-byte base58 addresses and catches chain mismatch', () => {
    expect(isValidEvmAddress(VALID_EVM)).toBe(true);
    expect(isValidEvmAddress('0x1234')).toBe(false);
    expect(isValidSolanaAddress(VALID_SOL)).toBe(true);
    expect(isValidSolanaAddress('So11111111111111111111111111111111111111112')).toBe(true);
    expect(isValidSolanaAddress('not-a-valid-sol-addr-0OIl')).toBe(false);

    expect(validateWatchAddress('bsc', '')).toBe('addressRequired');
    expect(validateWatchAddress('bsc', VALID_EVM)).toBeNull();
    expect(validateWatchAddress('bsc', VALID_SOL)).toBe('chainMismatchBsc');
    expect(validateWatchAddress('solana', VALID_EVM)).toBe('chainMismatchSol');
    expect(validateWatchAddress('solana', VALID_SOL)).toBeNull();

    expect(validateWatchMetadata('a'.repeat(65), '')).toBe('labelTooLong');
    expect(validateWatchMetadata('ok', 'n'.repeat(281))).toBe('noteTooLong');
    expect(validateWatchMetadata('ok', 'fine')).toBeNull();
  });
});

describe('WatchConsoleView', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    useWalletUiStore.setState({ activeChain: 'bsc', toastMessage: null });
    (router.push as jest.Mock).mockClear();
    (router.replace as jest.Mock).mockClear();
    (router.back as jest.Mock).mockClear();
    (router.canGoBack as jest.Mock).mockReturnValue(false);
    (useNavigation as jest.Mock).mockReturnValue({
      getState: jest.fn(() => ({ index: 0, routes: [{ name: 'watch' }] })),
    });
  });

  it('shows honest empty watchlist and NO_WALLETS activity state without P1 placeholder', async () => {
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'bsc',
      items: [],
      limit: 100,
    });
    jest.spyOn(watchApi, 'listActivity').mockResolvedValue(makeActivityResponse('bsc'));

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(() => expect(screen.getByTestId('watch-empty-state')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId('watch-activity-no-wallets')).toBeTruthy());

    expect(screen.getByText('钱包追踪')).toBeTruthy();
    expect(screen.getByText('KOL 观察列表')).toBeTruthy();
    expect(screen.queryByText('聪明钱雷达')).toBeNull();
    expect(screen.queryByText('净买入')).toBeNull();
    expect(screen.queryByText('跟单买入')).toBeNull();
    expect(screen.getByText('当前链还没有观察钱包')).toBeTruthy();
    expect(screen.getByText('当前链暂无观察钱包')).toBeTruthy();
    expect(screen.queryByText('动态将在 P1 提供')).toBeNull();
    expect(screen.queryByText('P1 待接入')).toBeNull();

    await fireEvent.press(screen.getByTestId('watch-empty-add-btn'));
    expect(screen.getByTestId('watch-add-form')).toBeTruthy();
    expect(
      screen.getByText('仅读取链上公开交易数据 · 无需任何私钥授权'),
    ).toBeTruthy();
    expect(screen.queryByText('聪明巨鲸')).toBeNull();
    expect(screen.queryByText('开启 AI 自动跟单预警')).toBeNull();

    await fireEvent.press(screen.getByTestId('watch-add-close-btn'));
    expect(screen.queryByTestId('watch-add-form')).toBeNull();
  });

  it('validates input, surfaces duplicate WATCH_WALLET_EXISTS, and closes sheet on successful add', async () => {
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'bsc',
      items: [],
      limit: 100,
    });
    jest.spyOn(watchApi, 'listActivity').mockResolvedValue(makeActivityResponse('bsc'));
    const createSpy = jest
      .spyOn(watchApi, 'createWallet')
      .mockRejectedValueOnce(
        new AppApiError('Already watched', { code: 'WATCH_WALLET_EXISTS', status: 409 }),
      )
      .mockResolvedValueOnce({
        id: 'w-created',
        chain: 'bsc',
        address: VALID_EVM,
        addressNormalized: VALID_EVM,
        label: 'Alpha',
        note: 'Manual watch',
        createdAt: '2026-11-27T07:00:00Z',
        updatedAt: '2026-11-27T07:00:00Z',
      });

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(() => expect(screen.getByTestId('watch-kol-rail-add-btn')).toBeTruthy());
    expect(screen.queryByTestId('watch-toggle-add-btn')).toBeNull();

    await fireEvent.press(screen.getByTestId('watch-kol-rail-add-btn'));
    expect(screen.getByTestId('watch-add-form')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('watch-address-input'), 'bad-addr');
    await fireEvent.press(screen.getByTestId('watch-submit-btn'));
    expect(screen.getByText(/请输入有效的 BSC/)).toBeTruthy();
    expect(createSpy).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('watch-address-input'), VALID_EVM);
    await fireEvent.changeText(screen.getByTestId('watch-label-input'), 'Alpha');
    await fireEvent.press(screen.getByTestId('watch-submit-btn'));

    await waitFor(() =>
      expect(screen.getByText('该地址已在当前链的观察名单中，不会覆盖原记录。')).toBeTruthy(),
    );
    expect(createSpy).toHaveBeenCalledWith({
      chain: 'bsc',
      address: VALID_EVM,
      label: 'Alpha',
      note: null,
    });
    expect(screen.getByTestId('watch-add-form')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('watch-note-input'), 'Manual watch');
    await fireEvent.press(screen.getByTestId('watch-submit-btn'));

    await waitFor(() => expect(screen.queryByTestId('watch-add-form')).toBeNull());
    expect(createSpy).toHaveBeenLastCalledWith({
      chain: 'bsc',
      address: VALID_EVM,
      label: 'Alpha',
      note: 'Manual watch',
    });
    expect(useWalletUiStore.getState().toastMessage).toBe('已添加到本机观察名单');
  });

  it('supports editing label/note, explorer link via openExternalUrl, and two-step delete confirm', async () => {
    const item = {
      id: 'w-1',
      chain: 'bsc' as const,
      address: VALID_EVM,
      addressNormalized: VALID_EVM,
      label: 'Tracked #1',
      note: 'Manual note <script>plain</script>',
      createdAt: '2026-11-27T01:00:00Z',
      updatedAt: '2026-11-27T01:00:00Z',
    };
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'bsc',
      items: [item],
      limit: 100,
    });
    jest.spyOn(watchApi, 'listWalletActivity').mockResolvedValue(
      makeActivityResponse('bsc', {
        walletId: item.id,
        state: 'EMPTY',
        fetchedAt: '2026-11-27T04:00:00Z',
      }),
    );
    const updateSpy = jest
      .spyOn(watchApi, 'updateWallet')
      .mockResolvedValue({ ...item, label: 'Renamed', note: 'Updated note' });
    const deleteSpy = jest
      .spyOn(watchApi, 'deleteWallet')
      .mockResolvedValue({ id: 'w-1', deleted: true });
    const openUrlSpy = jest.spyOn(platform, 'openExternalUrl').mockResolvedValue(true);

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(() => expect(screen.getByTestId('watch-wallet-card-w-1')).toBeTruthy());
    expect(screen.getByText('Manual note <script>plain</script>')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('浏览器查看'));
    expect(openUrlSpy).toHaveBeenCalledWith(`https://bscscan.com/address/${VALID_EVM}`);

    await fireEvent.press(screen.getByTestId('watch-edit-btn-w-1'));
    expect(screen.getByText(/地址不可修改/)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('watch-edit-label-w-1'), 'Renamed');
    await fireEvent.changeText(screen.getByTestId('watch-edit-note-w-1'), 'Updated note');
    await fireEvent.press(screen.getByTestId('watch-edit-save-w-1'));
    await waitFor(() =>
      expect(updateSpy).toHaveBeenCalledWith('w-1', { label: 'Renamed', note: 'Updated note' }),
    );

    await fireEvent.press(screen.getByTestId('watch-delete-btn-w-1'));
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(screen.getByText('删除后不再追踪，记录不可恢复。')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('watch-delete-confirm-btn-w-1'));
    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith('w-1'));
  });

  it('uses router.back() only when previous route is /market, otherwise replaces with /market', async () => {
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'bsc',
      items: [],
      limit: 100,
    });
    jest.spyOn(watchApi, 'listActivity').mockResolvedValue(makeActivityResponse('bsc'));

    (router.canGoBack as jest.Mock).mockReturnValue(true);
    (useNavigation as jest.Mock).mockReturnValue({
      getState: jest.fn(() => ({ index: 1, routes: [{ name: 'settings' }, { name: 'watch' }] })),
    });
    const screenNonMarket = await renderWithProviders(<WatchConsoleView />);
    await waitFor(() => expect(screenNonMarket.getByTestId('watch-back-btn')).toBeTruthy());
    await fireEvent.press(screenNonMarket.getByTestId('watch-back-btn'));
    expect(router.replace).toHaveBeenCalledWith('/market');
    expect(router.back).not.toHaveBeenCalled();

    (router.replace as jest.Mock).mockClear();
    (useNavigation as jest.Mock).mockReturnValue({
      getState: jest.fn(() => ({ index: 1, routes: [{ name: 'market' }, { name: 'watch' }] })),
    });
    const screenFromMarket = await renderWithProviders(<WatchConsoleView />);
    await waitFor(() => expect(screenFromMarket.getByTestId('watch-back-btn')).toBeTruthy());
    await fireEvent.press(screenFromMarket.getByTestId('watch-back-btn'));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });
});
