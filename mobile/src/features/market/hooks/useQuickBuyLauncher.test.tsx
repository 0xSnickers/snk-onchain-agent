import { Pressable, Text } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import { marketApi } from '@/features/market/api/marketApi';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { renderWithProviders } from '@/test/render';
import {
  OFFICIAL_BSC_USDT_ADDRESS,
  OFFICIAL_SOLANA_USDT_MINT,
} from '../utils/officialTokens';
import { useQuickBuyLauncher } from './useQuickBuyLauncher';

function LauncherHarness() {
  const { openSwapPreview } = useQuickBuyLauncher();
  const openQuickBuy = useWalletUiStore((state) => state.openQuickBuy);
  return (
    <>
      <Pressable testID="trigger-default-swap" onPress={() => void openSwapPreview()}>
        <Text>Default Swap</Text>
      </Pressable>
      <Pressable
        testID="trigger-meme-swap"
        onPress={() =>
          openQuickBuy({
            symbol: 'PEPE',
            name: 'Pepe Meme',
            address: '0x3333333333333333333333333333333333333333',
            chain: 'bsc',
            priceUsd: '0.01',
            changePercent: 15,
            volumeUsd: 250000,
            imageUrl: 'https://cdn.dexscreener.com/cms/images/pepe.png',
          })
        }
      >
        <Text>Meme Swap</Text>
      </Pressable>
    </>
  );
}

describe('useQuickBuyLauncher', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    useWalletUiStore.setState({
      activeChain: 'bsc',
      quickBuyTarget: null,
      lastQuickBuyTarget: null,
      toastMessage: null,
    });
  });

  it('opens official BSC USDT without reusing lastQuickBuyTarget or fetching trending tokens', async () => {
    const trendingSpy = jest.spyOn(marketApi, 'trendingTokens');
    useWalletUiStore.setState({
      activeChain: 'bsc',
      lastQuickBuyTarget: {
        symbol: 'OLDMEME',
        name: 'Old Meme',
        address: '0x2222222222222222222222222222222222222222',
        chain: 'bsc',
        priceUsd: '0.5',
        changePercent: 5,
        volumeUsd: 100000,
      },
    });

    const screen = await renderWithProviders(<LauncherHarness />);
    await fireEvent.press(screen.getByTestId('trigger-default-swap'));

    expect(trendingSpy).not.toHaveBeenCalled();
    expect(useWalletUiStore.getState().quickBuyTarget).toEqual({
      symbol: 'USDT',
      name: 'Tether USD',
      address: OFFICIAL_BSC_USDT_ADDRESS,
      chain: 'bsc',
      priceUsd: null,
      changePercent: null,
      volumeUsd: null,
      imageUrl: null,
    });
  });

  it('opens official Solana USDT when activeChain is solana', async () => {
    const trendingSpy = jest.spyOn(marketApi, 'trendingTokens');
    useWalletUiStore.setState({
      activeChain: 'solana',
      lastQuickBuyTarget: {
        symbol: 'SOLMEME',
        name: 'Sol Meme',
        address: 'So11111111111111111111111111111111111111112',
        chain: 'solana',
        priceUsd: '0.1',
        changePercent: 2,
        volumeUsd: 50000,
      },
    });

    const screen = await renderWithProviders(<LauncherHarness />);
    await fireEvent.press(screen.getByTestId('trigger-default-swap'));

    expect(trendingSpy).not.toHaveBeenCalled();
    expect(useWalletUiStore.getState().quickBuyTarget).toEqual({
      symbol: 'USDT',
      name: 'Tether USD',
      address: OFFICIAL_SOLANA_USDT_MINT,
      chain: 'solana',
      priceUsd: null,
      changePercent: null,
      volumeUsd: null,
      imageUrl: null,
    });
  });

  it('keeps explicit MEME openQuickBuy target intact and does not overwrite an already-open target', async () => {
    const screen = await renderWithProviders(<LauncherHarness />);

    await fireEvent.press(screen.getByTestId('trigger-meme-swap'));
    expect(useWalletUiStore.getState().quickBuyTarget?.symbol).toBe('PEPE');
    expect(useWalletUiStore.getState().quickBuyTarget?.address).toBe(
      '0x3333333333333333333333333333333333333333',
    );

    // Calling default swap while MEME sheet is already open must not overwrite it
    await fireEvent.press(screen.getByTestId('trigger-default-swap'));
    expect(useWalletUiStore.getState().quickBuyTarget?.symbol).toBe('PEPE');

    // After closing MEME sheet, default swap opens official USDT rather than reusing PEPE
    useWalletUiStore.getState().closeQuickBuy();
    await fireEvent.press(screen.getByTestId('trigger-default-swap'));
    expect(useWalletUiStore.getState().quickBuyTarget?.symbol).toBe('USDT');
    expect(useWalletUiStore.getState().quickBuyTarget?.address).toBe(OFFICIAL_BSC_USDT_ADDRESS);
  });
});
