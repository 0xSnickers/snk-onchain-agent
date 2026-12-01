import { fireEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { USDT_ICON_ASSET } from '@/components/ui/UsdtIcon';
import { sniperApi } from '@/features/sniper/api/sniperApi';
import { renderWithProviders } from '@/test/render';
import { walletApi } from '../api/walletApi';
import { useWalletUiStore } from '../store/walletUiStore';
import { ReceiveTokenView } from './ReceiveTokenView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) },
}));

const BSC_ADDR = '0x1111111111111111111111111111111111111111';
const LEDGER_ADDR = '0xe119136669ebbcfee2e7192176f15771f0eb5df0';
const SOL_ADDR = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

describe('ReceiveTokenView connected wallet address source', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    (router.push as jest.Mock).mockClear();
    useWalletUiStore.setState({ activeChain: 'bsc', selectedWalletScope: undefined });
  });

  it('does not render QR or read delegation sessions / ledger identity when UNCONNECTED', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    const identitySpy = jest.spyOn(walletApi, 'identity').mockResolvedValue({
      address: LEDGER_ADDR,
      scope: `EVM:${LEDGER_ADDR}`,
      addresses: [],
    });
    const sessionsSpy = jest.spyOn(sniperApi, 'sessions').mockResolvedValue([
      {
        id: 'w1',
        role: 'FREE_MINT',
        isDefault: true,
        walletScope: `EVM:${LEDGER_ADDR}`,
        state: 'UNCONNECTED',
        paused: false,
        heartbeatAt: null,
        online: false,
      },
    ]);
    const holdingsSpy = jest.spyOn(walletApi, 'holdings');

    const screen = await renderWithProviders(<ReceiveTokenView />);
    await waitFor(() => expect(screen.getByTestId('receive-unconnected-card')).toBeTruthy());

    expect(screen.queryAllByLabelText(/^QR:/)).toHaveLength(0);
    expect(screen.getByRole('button', { name: '设定金额' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '分享地址' })).toBeDisabled();
    expect(identitySpy).not.toHaveBeenCalled();
    expect(sessionsSpy).not.toHaveBeenCalled();
    expect(holdingsSpy).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('receive-connect-cta'));
    expect(router.push).toHaveBeenCalledWith('/connect');
  });

  it('uses only CONNECTED status.addresses for BSC receive QR and never uses ledger identity or delegation sessions', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({
      status: 'CONNECTED',
      login: null,
      addresses: [
        { binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR },
        { binanceChainId: 'CT_501', chainName: 'Solana', address: SOL_ADDR },
      ],
    });
    const identitySpy = jest.spyOn(walletApi, 'identity');
    const sessionsSpy = jest.spyOn(sniperApi, 'sessions');
    jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: BSC_ADDR,
      scope: `EVM:${BSC_ADDR}`,
      chainId: '56',
      source: 'BSC_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-11-28T00:00:00Z',
      bnbPriceUsd: null,
      solPriceUsd: null,
      holdersSnapshot: null,
      failures: [],
      assets: [],
    });

    const screen = await renderWithProviders(<ReceiveTokenView />);
    await waitFor(() => expect(screen.getByLabelText(`QR:${BSC_ADDR}`)).toBeTruthy());

    expect(screen.queryByLabelText(`QR:${LEDGER_ADDR}`)).toBeNull();
    expect(identitySpy).not.toHaveBeenCalled();
    expect(sessionsSpy).not.toHaveBeenCalled();

    expect(screen.queryByText(/自动理财/)).toBeNull();
    expect(screen.queryByText(/7\.8%\s*APY/i)).toBeNull();
    expect(screen.queryByText(/Binance Pay/i)).toBeNull();
    expect(screen.queryByText(/币安内部通道/)).toBeNull();
    expect(screen.queryByText(/从币安交易所快速划转/)).toBeNull();

    // Switching BSC receive asset to official USDT renders bundled Tether icon instead of ₮
    await fireEvent.press(screen.getByText('切换资产'));
    expect(screen.getByTestId('receive-asset-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );
    expect(screen.queryByText('₮')).toBeNull();
  });

  it('switches receive QR to Solana status.addresses entry when activeChain is solana', async () => {
    useWalletUiStore.setState({ activeChain: 'solana' });
    jest.spyOn(walletApi, 'status').mockResolvedValue({
      status: 'CONNECTED',
      login: null,
      addresses: [
        { binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR },
        { binanceChainId: 'CT_501', chainName: 'Solana', address: SOL_ADDR },
      ],
    });
    jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: SOL_ADDR,
      scope: `SOLANA:${SOL_ADDR}`,
      chainId: 'CT_501',
      source: 'SOLANA_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-11-28T00:00:00Z',
      bnbPriceUsd: null,
      solPriceUsd: null,
      holdersSnapshot: null,
      failures: [],
      assets: [],
    });

    const screen = await renderWithProviders(<ReceiveTokenView />);
    await waitFor(() => expect(screen.getByLabelText(`QR:${SOL_ADDR}`)).toBeTruthy());
    expect(screen.queryByLabelText(`QR:${BSC_ADDR}`)).toBeNull();
  });
});
