import { fireEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderWithProviders } from '@/test/render';
import { walletApi } from '../api/walletApi';
import { useWalletUiStore } from '../store/walletUiStore';
import { SendTokenView } from './SendTokenView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) },
}));

const BSC_ADDR = '0x1111111111111111111111111111111111111111';
const SOL_ADDR = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

describe('SendTokenView connected wallet source and boundaries', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    (router.push as jest.Mock).mockClear();
    useWalletUiStore.setState({ activeChain: 'bsc' });
  });

  it('guides to /connect without fetching or displaying ledger balances when UNCONNECTED', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    const holdingsSpy = jest.spyOn(walletApi, 'holdings');

    const screen = await renderWithProviders(<SendTokenView />);
    await waitFor(() => expect(screen.getByTestId('send-unconnected-card')).toBeTruthy());
    expect(holdingsSpy).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('send-connect-cta'));
    expect(router.push).toHaveBeenCalledWith('/connect');
  });

  it('shows visual recommended badge on default 0.5% slippage with connected wallet balance', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({
      status: 'CONNECTED',
      login: null,
      addresses: [{ binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR }],
    });
    jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: BSC_ADDR,
      scope: `EVM:${BSC_ADDR}`,
      chainId: '56',
      source: 'BSC_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-11-28T08:00:00Z',
      bnbPriceUsd: '600',
      solPriceUsd: null,
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '0.25',
          decimals: 18,
          valueUsd: '150',
          holders: null,
          holdersConfidence: null,
          imageUrl: null,
        },
      ],
    });

    const screen = await renderWithProviders(<SendTokenView />);
    await waitFor(() => expect(screen.getByText(/0\.25 BNB/)).toBeTruthy());

    expect(screen.getByTestId('send-slippage-recommended-badge')).toBeTruthy();
    expect(screen.getByText('推荐')).toBeTruthy();
    expect(screen.getByText('校验并查看委托执行指令')).toBeTruthy();
    expect(screen.getByText('委托指令 · 不在本机执行')).toBeTruthy();
    expect(screen.getByText('不广播')).toBeTruthy();

    expect(screen.queryByText(/确认并签名发送/)).toBeNull();
    expect(screen.queryByText(/硬件生物密钥/)).toBeNull();
    expect(screen.queryByText(/正在构建签名与广播通道/)).toBeNull();
    expect(screen.queryByText(/92\.40 SOL/)).toBeNull();
    expect(screen.queryByText(/WALLET_DELEGATED/)).toBeNull();
    expect(screen.queryByText(/Grok Bot/)).toBeNull();

    // Ratio buttons still compute amount from parent connected balanceNum after A-04 cleanup
    await fireEvent.press(screen.getByText('50%'));
    expect(screen.getByLabelText('转账数量').props.value).toBe('0.125');
    await fireEvent.press(screen.getByText('100%'));
    expect(screen.getByLabelText('转账数量').props.value).toBe('0.25');
  });

  it('uses Solana recipient placeholder and validation error copy without requiring 0x addresses when activeChain is solana', async () => {
    useWalletUiStore.setState({ activeChain: 'solana' });
    jest.spyOn(walletApi, 'status').mockResolvedValue({
      status: 'CONNECTED',
      login: null,
      addresses: [{ binanceChainId: 'CT_501', chainName: 'Solana', address: SOL_ADDR }],
    });
    jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: SOL_ADDR,
      scope: `SOLANA:${SOL_ADDR}`,
      chainId: 'CT_501',
      source: 'SOLANA_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-11-28T08:00:00Z',
      bnbPriceUsd: null,
      solPriceUsd: '140',
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'SOL',
          name: 'Solana',
          contractAddress: null,
          balance: '1.2',
          decimals: 9,
          valueUsd: '168',
          holders: null,
          holdersConfidence: null,
          imageUrl: null,
        },
      ],
    });

    const screen = await renderWithProviders(<SendTokenView />);
    await waitFor(() => expect(screen.getByText(/1\.2 SOL/)).toBeTruthy());

    const input = screen.getByPlaceholderText('输入 Solana 接收地址 (Base58)');
    expect(input).toBeTruthy();
    expect(screen.queryByPlaceholderText(/0x/)).toBeNull();
    expect(screen.queryByText(/WALLET_DELEGATED/)).toBeNull();
    expect(screen.queryByText(/Grok Bot/)).toBeNull();

    await fireEvent.changeText(input, BSC_ADDR);
    expect(screen.getByText('请输入有效的 Solana 钱包地址')).toBeTruthy();
    expect(screen.queryByText(/BNB Chain EVM/)).toBeNull();

    await fireEvent.changeText(input, SOL_ADDR);
    expect(screen.getByText('格式已校验')).toBeTruthy();
  });
});
