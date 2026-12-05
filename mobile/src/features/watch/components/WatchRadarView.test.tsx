import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { WatchRadarSignal } from '@snk/contracts';
import { OFFICIAL_BSC_USDT_ADDRESS, USDT_ICON_ASSET } from '@/components/ui/UsdtIcon';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { renderWithProviders } from '@/test/render';
import { watchApi } from '../api/watchApi';
import { resetWatchStreamHubForTest } from '../utils/watchStreamHub';
import { WatchRadarView } from './WatchRadarView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
}));

type Listener = (ev: MessageEvent) => void;

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  listeners = new Map<string, Set<Listener>>();
  closed = false;

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, cb: Listener) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(cb);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, cb: Listener) {
    this.listeners.get(type)?.delete(cb);
  }

  emit(type: string, data?: unknown) {
    const ev = { data: data === undefined ? '' : JSON.stringify(data) } as MessageEvent;
    for (const cb of this.listeners.get(type) ?? []) cb(ev);
  }

  close() {
    this.closed = true;
  }
}

const SIGNAL_1: WatchRadarSignal = {
  id: 'bsc:0x773ca58d0b8cf6492d879d4c909c1134e5af7777',
  chain: 'bsc',
  tokenAddress: '0x773ca58d0b8cf6492d879d4c909c1134e5af7777',
  tokenSymbol: 'USD0',
  tokenName: 'USD0',
  imageUrl: null,
  buyerCount: 2,
  buyTxCount: 3,
  totalBuyUsd: '149.85',
  totalQuoteAmountUi: '0.271',
  quoteTokenSymbol: 'BNB',
  firstBuyAt: '2026-11-28T07:00:53.000Z',
  lastBuyAt: '2026-11-28T07:07:32.000Z',
  latestFetchedAt: '2026-11-28T07:07:35.000Z',
  spanSeconds: 399,
  buyers: [
    {
      walletId: 'w-1',
      address: '0x1111111111111111111111111111111111111111',
      label: 'TOM',
      avatarUrl: null,
      twitterUsername: 'okmetom',
      twitterName: 'TOM',
      buyCount: 2,
      totalUsd: '82.97',
      totalQuoteAmountUi: '0.15',
      quoteTokenSymbol: 'BNB',
      amountUi: '13260000',
      lastBuyAt: '2026-11-28T07:07:32.000Z',
      txHash: '0xtx1',
      explorerUrl: 'https://bscscan.com/tx/0xtx1',
    },
    {
      walletId: 'w-2',
      address: '0x2222222222222222222222222222222222222222',
      label: 'Cedric',
      avatarUrl: null,
      twitterUsername: 'cedric_kol',
      twitterName: 'Cedric',
      buyCount: 1,
      totalUsd: '66.88',
      totalQuoteAmountUi: '0.121',
      quoteTokenSymbol: 'BNB',
      amountUi: '5510000',
      lastBuyAt: '2026-11-28T07:00:53.000Z',
      txHash: '0xtx2',
      explorerUrl: 'https://bscscan.com/tx/0xtx2',
    },
  ],
};

describe('WatchRadarView (>= 2 wallets convergence buy radar)', () => {
  const originalEventSource = globalThis.EventSource;

  beforeEach(() => {
    resetWatchStreamHubForTest();
    jest.restoreAllMocks();
    (router.push as jest.Mock).mockClear();
    MockEventSource.instances = [];
    (globalThis as unknown as { EventSource: typeof MockEventSource }).EventSource = MockEventSource;
    useWalletUiStore.setState({
      activeChain: 'bsc',
      quickBuyTarget: null,
      toastMessage: null,
    });
  });

  afterAll(() => {
    (globalThis as unknown as { EventSource: typeof EventSource }).EventSource = originalEventSource;
  });

  it('displays >= 2 wallet convergence buys, reacts to live BUY SSE, and supports window/threshold switching', async () => {
    const radarSpy = jest.spyOn(watchApi, 'listRadar').mockResolvedValue({
      chain: 'bsc',
      windowMinutes: 60,
      minWallets: 2,
      trackedWalletCount: 6,
      state: 'READY',
      fetchedAt: '2026-11-28T07:08:00.000Z',
      items: [SIGNAL_1],
    });

    const screen = await renderWithProviders(<WatchRadarView />);
    await waitFor(() => expect(screen.getByTestId(`watch-radar-card-${SIGNAL_1.id}`)).toBeTruthy());

    expect(radarSpy).toHaveBeenCalledWith('bsc', 60, 2);
    expect(screen.getByText('共振雷达')).toBeTruthy();
    expect(screen.getByText('USD0')).toBeTruthy();
    expect(screen.getByText('2 地址同买')).toBeTruthy();
    expect(screen.getByText('TOM')).toBeTruthy();
    expect(screen.getByText('Cedric')).toBeTruthy();
    expect(MockEventSource.instances).toHaveLength(1);

    await act(async () => {
      MockEventSource.instances[0]!.emit('connected', { chain: 'bsc' });
    });
    await waitFor(() => expect(screen.getByText('LIVE 实时推送')).toBeTruthy());

    // SELL events are ignored by BUY-convergence toast/counter
    await act(async () => {
      MockEventSource.instances[0]!.emit('activity', {
        chain: 'bsc',
        walletId: 'w-1',
        date: '2026-11-28',
        insertedCount: 1,
        tradeCount: 1,
        latestTrade: {
          direction: 'SELL',
          tokenSymbol: 'USD0',
          valueUsd: '60',
          quoteAmountUi: '0.1',
          quoteTokenSymbol: 'BNB',
        },
        emittedAt: '2026-11-28T07:08:10.000Z',
      });
    });
    expect(screen.getByText('监听待命')).toBeTruthy();

    // BUY SSE push updates counter & toast
    await act(async () => {
      MockEventSource.instances[0]!.emit('activity', {
        chain: 'bsc',
        walletId: 'w-2',
        date: '2026-11-28',
        insertedCount: 1,
        tradeCount: 1,
        latestTrade: {
          direction: 'BUY',
          tokenSymbol: 'USD0',
          valueUsd: '66.88',
          quoteAmountUi: '0.121',
          quoteTokenSymbol: 'BNB',
        },
        emittedAt: '2026-11-28T07:08:20.000Z',
      });
    });
    await waitFor(() => expect(screen.getByText('+1 笔')).toBeTruthy());
    expect(useWalletUiStore.getState().toastMessage).toContain('USD0');

    // Window & minWallets selectors trigger backend re-query
    await fireEvent.press(screen.getByTestId('watch-radar-window-360'));
    await waitFor(() => expect(radarSpy).toHaveBeenCalledWith('bsc', 360, 2));

    await fireEvent.press(screen.getByTestId('watch-radar-min-3'));
    await waitFor(() => expect(radarSpy).toHaveBeenCalledWith('bsc', 360, 3));

    // Chart & QuickBuy triggers
    await fireEvent.press(screen.getByTestId(`watch-radar-chart-${SIGNAL_1.id}`));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/token/[chain]/[address]',
      params: { chain: 'bsc', address: SIGNAL_1.tokenAddress },
    });

    await fireEvent.press(screen.getByTestId(`watch-radar-swap-${SIGNAL_1.id}`));
    expect(useWalletUiStore.getState().quickBuyTarget?.address).toBe(SIGNAL_1.tokenAddress);
  });

  it('passes tokenAddress and chain to WatchRadarCard TokenAvatar for official BSC USDT', async () => {
    const usdtSignal: WatchRadarSignal = {
      ...SIGNAL_1,
      id: `bsc:${OFFICIAL_BSC_USDT_ADDRESS.toLowerCase()}`,
      tokenAddress: OFFICIAL_BSC_USDT_ADDRESS,
      tokenSymbol: 'USDT',
      tokenName: 'Tether USD',
      imageUrl: null,
    };
    jest.spyOn(watchApi, 'listRadar').mockResolvedValue({
      chain: 'bsc',
      windowMinutes: 60,
      minWallets: 2,
      trackedWalletCount: 6,
      state: 'READY',
      fetchedAt: '2026-11-28T07:08:00.000Z',
      items: [usdtSignal],
    });

    const screen = await renderWithProviders(<WatchRadarView />);
    await waitFor(() =>
      expect(
        screen.getByTestId(`watch-radar-avatar-${usdtSignal.id}-official-usdt-img`).props.source,
      ).toBe(USDT_ICON_ASSET),
    );
    expect(screen.queryByTestId(`watch-radar-avatar-${usdtSignal.id}-fallback`)).toBeNull();
  });
});
