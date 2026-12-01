import { StyleSheet } from 'react-native';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { OFFICIAL_BSC_USDT_ADDRESS, USDT_ICON_ASSET } from '@/components/ui/UsdtIcon';
import { AppApiError } from '@/core/http/apiError';
import { marketApi } from '@/features/market/api/marketApi';
import { useTokenSnapshotStore } from '@/features/market/store/tokenSnapshotStore';
import { useWalletUiStore } from '@/features/wallet';
import { renderWithProviders } from '@/test/render';
import { MarketFeedView } from './MarketFeedView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
}));

describe('MarketFeedView', () => {
  beforeEach(() => {
    useWalletUiStore.setState({ activeChain: 'bsc', quickBuyTarget: null });
    jest.restoreAllMocks();
    (router.push as jest.Mock).mockClear();
  });

  it('renders live GMGN trending tokens and opens Quick Buy target', async () => {
    jest.spyOn(marketApi, 'trendingTokens').mockResolvedValue({
      source: 'GMGN',
      chain: 'bsc',
      interval: '1h',
      fetchedAt: '2026-11-26T00:00:00Z',
      tokens: [
        {
          chain: 'bsc',
          address: '0x2222222222222222222222222222222222222222',
          symbol: 'ACT',
          name: 'Act Prophecy',
          imageUrl: 'https://gmgn.ai/external-res/act.webp',
          priceUsd: '0.186',
          changePercent: 34.8,
          volumeUsd: 1200000,
          liquidityUsd: 450000,
          marketCapUsd: 186200000,
          holders: 4200,
          platform: 'PancakeSwap',
          url: 'https://dexscreener.com/bsc/0x2222222222222222222222222222222222222222',
        },
        {
          chain: 'bsc',
          address: '0x3333333333333333333333333333333333333333',
          symbol: 'NOIMG',
          name: 'No Image Token',
          imageUrl: 'http://insecure.example/logo.png',
          priceUsd: '0.02',
          changePercent: -5.2,
          volumeUsd: 10000,
          liquidityUsd: 25000,
          marketCapUsd: 500000,
          holders: 120,
          platform: 'PancakeSwap',
          url: 'https://dexscreener.com/bsc/0x3333333333333333333333333333333333333333',
        },
      ],
    });

    const screen = await renderWithProviders(<MarketFeedView />);
    await waitFor(() => expect(screen.getByText('ACT')).toBeTruthy());
    expect(screen.getByText('$0.186')).toBeTruthy();

    const avatarImg = screen.getByTestId('market-token-avatar-img');
    expect(avatarImg.props.source).toEqual({ uri: 'https://gmgn.ai/external-res/act.webp' });
    expect(screen.getByTestId('market-token-avatar-fallback')).toBeTruthy();

    await fireEvent.press(screen.getAllByText('快速购买')[0]!);
    expect(useWalletUiStore.getState().quickBuyTarget?.symbol).toBe('ACT');
    expect(useWalletUiStore.getState().quickBuyTarget?.imageUrl).toBe(
      'https://gmgn.ai/external-res/act.webp',
    );
    expect(router.push).not.toHaveBeenCalled();

    await fireEvent.press(
      screen.getByTestId('market-token-card-bsc-0x2222222222222222222222222222222222222222'),
    );
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/token/[chain]/[address]',
      params: { chain: 'bsc', address: '0x2222222222222222222222222222222222222222' },
    });
    const snapshot =
      useTokenSnapshotStore.getState().snapshots['bsc:0x2222222222222222222222222222222222222222'];
    expect(snapshot?.symbol).toBe('ACT');
    expect(snapshot?.priceUsd).toBe('0.186');
  });

  it('surfaces upstream GMGN error explicitly without masking as empty list', async () => {
    jest
      .spyOn(marketApi, 'trendingTokens')
      .mockRejectedValue(new AppApiError('GMGN CLI not configured', { code: 'GMGN_NOT_CONFIGURED', status: 409 }));

    const screen = await renderWithProviders(<MarketFeedView />);
    await waitFor(() => expect(screen.getByText('GMGN_NOT_CONFIGURED')).toBeTruthy());
    expect(screen.getByText('GMGN CLI not configured')).toBeTruthy();
  });

  it('routes Wallet Tracker pill to /watch instead of /radar', async () => {
    jest.spyOn(marketApi, 'trendingTokens').mockResolvedValue({
      source: 'GMGN',
      chain: 'bsc',
      interval: '1h',
      fetchedAt: '2026-11-27T00:00:00Z',
      tokens: [],
    });

    const screen = await renderWithProviders(<MarketFeedView />);
    await waitFor(() => expect(screen.getByText('钱包追踪')).toBeTruthy());
    expect(screen.queryByText('聪明钱雷达')).toBeNull();
    expect(screen.getByTestId('market-pill-rail')).toBeTruthy();
    expect(screen.getByText('开盘热度')).toBeTruthy();
    expect(screen.getByText('Agent 发射盘')).toBeTruthy();
    expect(screen.getByText('Four 狙击')).toBeTruthy();
    expect(screen.getByPlaceholderText('搜索代币符号或合约地址…')).toBeTruthy();
    expect(screen.queryByPlaceholderText(/DEX Screener 24h/)).toBeNull();

    await fireEvent.press(screen.getByTestId('market-smart-money-pill'));
    expect(router.push).toHaveBeenCalledWith('/watch');
    expect(router.push).not.toHaveBeenCalledWith('/radar');
  });

  it('keeps the category pill rail from filling leftover vertical space', async () => {
    jest.spyOn(marketApi, 'trendingTokens').mockResolvedValue({
      source: 'GMGN',
      chain: 'bsc',
      interval: '1h',
      fetchedAt: '2026-11-30T00:00:00Z',
      tokens: [],
    });

    const screen = await renderWithProviders(<MarketFeedView />);
    await waitFor(() => expect(screen.getByTestId('market-pill-rail')).toBeTruthy());
    const rail = screen.getByTestId('market-pill-rail');
    const railStyle = StyleSheet.flatten(rail.props.style);
    const railContentStyle = StyleSheet.flatten(rail.props.contentContainerStyle);
    expect(railStyle.flexGrow).toBe(0);
    expect(railStyle.flexShrink).toBe(0);
    expect(railContentStyle.alignItems).toBe('center');
    expect(railContentStyle.flexGrow).toBe(0);

    const radarPill = screen.getByTestId('market-smart-money-pill');
    const pillStyle = StyleSheet.flatten(radarPill.props.style);
    expect(pillStyle.alignSelf).toBe('center');
    expect(pillStyle.flexGrow).not.toBe(1);
    expect(screen.getByText('钱包追踪')).toBeTruthy();
  });

  it('passes tokenAddress and chain to MarketTokenCard TokenAvatar so official USDT uses bundled Tether icon', async () => {
    jest.spyOn(marketApi, 'trendingTokens').mockResolvedValue({
      source: 'GMGN',
      chain: 'bsc',
      interval: '1h',
      fetchedAt: '2026-11-28T00:00:00Z',
      tokens: [
        {
          chain: 'bsc',
          address: OFFICIAL_BSC_USDT_ADDRESS,
          symbol: 'USDT',
          name: 'Tether USD',
          imageUrl: null,
          priceUsd: '1',
          changePercent: 0,
          volumeUsd: 500000,
          liquidityUsd: 1000000,
          marketCapUsd: 10000000,
          holders: 1000,
          platform: 'PancakeSwap',
          url: '',
        },
      ],
    });

    const screen = await renderWithProviders(<MarketFeedView />);
    await waitFor(() =>
      expect(screen.getByTestId('market-token-avatar-official-usdt-img').props.source).toBe(
        USDT_ICON_ASSET,
      ),
    );
    expect(screen.queryByTestId('market-token-avatar-fallback')).toBeNull();
  });
});
