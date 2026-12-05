import { fireEvent } from '@testing-library/react-native';
import type { MarketTokenPositions } from '@snk/contracts';
import { renderWithProviders } from '@/test/render';
import {
  resolveLivePositions,
  TokenTrackedPositionsCard,
} from './TokenTrackedPositionsCard';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
}));

const mockRefetch = jest.fn();
let mockQueryState: {
  data?: MarketTokenPositions;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  refetch: jest.Mock;
} = {
  isLoading: false,
  isError: false,
  isFetching: false,
  refetch: mockRefetch,
};

jest.mock('../hooks/useMarketData', () => ({
  useMarketTokenPositionsQuery: () => mockQueryState,
}));

const samplePositions: MarketTokenPositions = {
  chain: 'bsc',
  address: '0x5f2f4c96e39d49b4a8c32ef749825f9eda5d7777',
  currentPriceUsd: 0.001,
  trackedWalletCount: 3,
  holdingWalletCount: 1,
  tradedWalletCount: 2,
  totalHoldingUsd: 500,
  totalBuyUsd: 400,
  totalSellUsd: 100,
  totalPnlUsd: 200,
  totalPnlPercent: 50,
  fetchedAt: '2026-11-28T09:00:00.000Z',
  items: [
    {
      walletId: 'w-hold',
      address: '0x1111111111111111111111111111111111111111',
      label: 'Alpha KOL',
      avatarUrl: 'https://unavatar.io/x/alpha',
      twitterUsername: 'alpha',
      status: 'HOLDING',
      balanceSource: 'ONCHAIN_RPC',
      holdingTokens: '500000',
      holdingUsd: 500,
      buyCount: 2,
      sellCount: 1,
      boughtTokens: '600000',
      soldTokens: '100000',
      totalBuyUsd: 300,
      totalSellUsd: 60,
      avgBuyPriceUsd: 0.0005,
      pnlUsd: 260,
      pnlPercent: 86.6667,
      lastTradeAt: '2026-11-28T08:50:00.000Z',
    },
    {
      walletId: 'w-closed',
      address: '0x2222222222222222222222222222222222222222',
      label: 'Exit KOL',
      avatarUrl: null,
      twitterUsername: null,
      status: 'CLOSED',
      balanceSource: 'LEDGER_ESTIMATE',
      holdingTokens: '0',
      holdingUsd: 0,
      buyCount: 1,
      sellCount: 1,
      boughtTokens: '100000',
      soldTokens: '100000',
      totalBuyUsd: 100,
      totalSellUsd: 40,
      avgBuyPriceUsd: 0.001,
      pnlUsd: -60,
      pnlPercent: -60,
      lastTradeAt: '2026-11-28T08:10:00.000Z',
    },
  ],
};

describe('TokenTrackedPositionsCard', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockRefetch.mockReset();
  });

  it('recomputes holding USD and PnL live when candle price changes', () => {
    const live = resolveLivePositions(samplePositions, '0.002');
    expect(live.items[0]?.holdingUsd).toBeCloseTo(1000, 4);
    expect(live.items[0]?.pnlUsd).toBeCloseTo(760, 4); // 60 + 1000 - 300
    expect(live.totalHoldingUsd).toBeCloseTo(1000, 4);
    expect(live.totalPnlUsd).toBeCloseTo(700, 4); // 760 - 60
  });

  it('renders summary, HOLDING & CLOSED rows, and jumps to /watch on row press', async () => {
    mockQueryState = {
      data: samplePositions,
      isLoading: false,
      isError: false,
      isFetching: false,
      refetch: mockRefetch,
    };

    const screen = await renderWithProviders(
      <TokenTrackedPositionsCard
        chain="bsc"
        address={samplePositions.address}
        symbol="MEOW"
        livePriceUsd="0.002"
      />,
    );

    expect(screen.getByTestId('token-positions-summary')).toBeTruthy();
    expect(screen.getByText('Alpha KOL')).toBeTruthy();
    expect(screen.getByText('Exit KOL')).toBeTruthy();
    expect(screen.getByText('+$760')).toBeTruthy();
    expect(screen.getByText('-$60')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('token-position-row-w-hold'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/watch',
      params: { walletId: 'w-hold' },
    });
  });

  it('renders empty state with manage watchlist button when no tracked wallet traded token', async () => {
    mockQueryState = {
      data: { ...samplePositions, holdingWalletCount: 0, tradedWalletCount: 0, items: [] },
      isLoading: false,
      isError: false,
      isFetching: false,
      refetch: mockRefetch,
    };

    const screen = await renderWithProviders(
      <TokenTrackedPositionsCard
        chain="bsc"
        address={samplePositions.address}
        symbol="MEOW"
      />,
    );

    await fireEvent.press(screen.getByTestId('token-positions-open-watch-btn'));
    expect(mockPush).toHaveBeenCalledWith('/watch');
  });
});
