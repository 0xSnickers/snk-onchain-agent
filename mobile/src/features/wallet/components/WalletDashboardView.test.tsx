import { StyleSheet } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { WalletHoldings, WalletStatus } from '@snk/contracts';
import { AppApiError } from '@/core/http/apiError';
import { CHAIN_ICON_ASSETS } from '@/components/ui/ChainIcon';
import { USDT_ICON_ASSET } from '@/components/ui/UsdtIcon';
import { activityApi } from '@/features/activity/api/activityApi';
import { marketApi } from '@/features/market/api/marketApi';
import { sniperApi } from '@/features/sniper/api/sniperApi';
import { walletApi } from '@/features/wallet/api/walletApi';
import { useWalletUiStore, walletKeys } from '@/features/wallet';
import { createQueryClient } from '@/services/queryClient';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { renderWithProviders } from '@/test/render';
import { formatHoldingsFetchedAt } from '../utils/formatHoldingsFetchedAt';
import { WalletDashboardView } from './WalletDashboardView';

const sampledAtLabel = (iso: string) =>
  `采样时间：${formatHoldingsFetchedAt(iso)}（Asia/Shanghai，UTC+8）`;
const recentFetchedAt = (ageMs: number) => new Date(Date.now() - ageMs).toISOString();

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  usePathname: () => '/',
}));

const BSC_ADDR = '0x1111111111111111111111111111111111111111';
const LEDGER_ADDR = '0xe119136669ebbcfee2e7192176f15771f0eb5df0';
const SOL_ADDR = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

const CONNECTED_STATUS: WalletStatus = {
  status: 'CONNECTED',
  login: null,
  addresses: [
    { binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR },
    { binanceChainId: 'CT_501', chainName: 'Solana', address: SOL_ADDR },
  ],
};

describe('WalletDashboardView', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    usePreferencesStore.setState({ locale: 'zh-CN' });
    useWalletUiStore.setState({
      activeChain: 'bsc',
      balanceHidden: false,
      selectedWalletScope: undefined,
      quickBuyTarget: null,
      lastQuickBuyTarget: null,
      toastMessage: null,
    });
    jest.restoreAllMocks();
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
    jest.spyOn(activityApi, 'listActivity').mockResolvedValue({
      walletAddress: BSC_ADDR,
      walletScope: `EVM:${BSC_ADDR}`,
      source: 'GROK_BOT_LEDGER',
      items: [],
      nextCursor: null,
    });
    jest.spyOn(activityApi, 'listRuns').mockResolvedValue({
      walletScope: `EVM:${BSC_ADDR}`,
      items: [],
      nextCursor: null,
    });
    jest.spyOn(walletApi, 'nativePrices').mockResolvedValue({
      source: 'CHAINLINK',
      quoteChain: 'bsc',
      bnbPriceUsd: null,
      solPriceUsd: null,
      fetchedAt: '2026-12-02T00:00:00.000Z',
    });
  });

  it('guides to /connect when UNCONNECTED without fetching ledger holdings or rendering delegation w1/w2/w3 pills', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    const holdingsSpy = jest.spyOn(walletApi, 'holdings');
    const identitySpy = jest.spyOn(walletApi, 'identity');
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

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByTestId('wallet-unconnected-card')).toBeTruthy());

    expect(screen.getByText('尚未连接 Binance Agentic Wallet')).toBeTruthy();
    expect(screen.getByText('尚未连接钱包 · 请前往扫码授权 Binance Agentic Wallet')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB —')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.queryByText('官方单价')).toBeNull();
    expect(screen.queryByText('Official Prices')).toBeNull();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();
    expect(screen.queryByText('DEFAULT')).toBeNull();
    expect(screen.queryByText(/\bW1\b/i)).toBeNull();
    expect(screen.queryByText(/\bW2\b/i)).toBeNull();
    expect(screen.queryByText(/\bW3\b/i)).toBeNull();
    expect(screen.queryByText(/0xe119/i)).toBeNull();
    expect(screen.queryByText(/Grok Bot/)).toBeNull();
    expect(holdingsSpy).not.toHaveBeenCalled();
    expect(identitySpy).not.toHaveBeenCalled();
    expect(sessionsSpy).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('wallet-connect-cta'));
    expect(router.push).toHaveBeenCalledWith('/connect');
  });

  it('renders verified connected-wallet holdings and toggles balance visibility without delegation pills', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    const sessionsSpy = jest.spyOn(sniperApi, 'sessions');
    const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: BSC_ADDR,
      scope: `EVM:${BSC_ADDR}`,
      chainId: '56',
      source: 'BSC_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-11-28T00:00:00Z',
      bnbPriceUsd: '554.86',
      solPriceUsd: '71.66',
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '1.5',
          decimals: 18,
          valueUsd: '900',
          holders: null,
          holdersConfidence: null,
        },
      ],
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getAllByText('$900.000000').length).toBeGreaterThan(0));
    expect(screen.getByTestId('wallet-hero-address-chip')).toBeTruthy();
    expect(screen.getByTestId('wallet-connect-pill')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $554.86')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $71.66')).toBeTruthy();
    expect(screen.getByTestId('wallet-native-price-bnb-icon-img')).toBeTruthy();
    expect(screen.getByTestId('wallet-native-price-sol-icon-img')).toBeTruthy();
    expect(screen.queryByText('官方单价')).toBeNull();
    expect(screen.queryByText('Official Prices')).toBeNull();
    expect(screen.queryByText('wallet.nativePricesLabel')).toBeNull();
    expect(screen.queryByText('仅计已连接钱包有公开美元报价的真实余额')).toBeNull();
    expect(
      screen.queryByText('Sums verified connected-wallet balances with public USD quotes only'),
    ).toBeNull();
    expect(screen.queryByText('wallet.valuationNote')).toBeNull();
    expect(screen.getByTestId('wallet-greeting-left').children).toHaveLength(1);
    expect(screen.getByTestId('wallet-recent-header-left').children).toHaveLength(1);
    expect(screen.getByText('全部')).toBeTruthy();
    expect(holdingsSpy).toHaveBeenCalledTimes(1);
    expect(holdingsSpy).toHaveBeenCalledWith('bsc');
    expect(screen.queryByText('DEFAULT')).toBeNull();
    expect(sessionsSpy).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('toggle-balance-visibility'));
    expect(screen.getByText('••••••••')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $554.86')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $71.66')).toBeTruthy();
  });

  it('omits removed English copy and decorative dots on connected home while preserving native price pills and view-all navigation', async () => {
    usePreferencesStore.setState({ locale: 'en-US' });
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: BSC_ADDR,
      scope: `EVM:${BSC_ADDR}`,
      chainId: '56',
      source: 'BSC_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-11-28T00:00:00Z',
      bnbPriceUsd: '554.86',
      solPriceUsd: '71.66',
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '1',
          decimals: 18,
          valueUsd: '554.86',
          holders: null,
          holdersConfidence: null,
        },
      ],
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getAllByText('$554.860000').length).toBeGreaterThan(0));
    expect(screen.getByText('Hello, Operator')).toBeTruthy();
    expect(screen.getByText('Recent Activity')).toBeTruthy();
    expect(screen.getByText('All')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $554.86')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $71.66')).toBeTruthy();
    expect(screen.queryByText('Official Prices')).toBeNull();
    expect(screen.queryByText('官方单价')).toBeNull();
    expect(screen.queryByText('wallet.nativePricesLabel')).toBeNull();
    expect(
      screen.queryByText('Sums verified connected-wallet balances with public USD quotes only'),
    ).toBeNull();
    expect(screen.queryByText('仅计已连接钱包有公开美元报价的真实余额')).toBeNull();
    expect(screen.queryByText('wallet.valuationNote')).toBeNull();
    expect(screen.getByTestId('wallet-greeting-left').children).toHaveLength(1);
    expect(screen.getByTestId('wallet-recent-header-left').children).toHaveLength(1);
  });

  it('blocks mismatched ledger holdings when CONNECTED so ledger assets never impersonate the connected wallet', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: LEDGER_ADDR,
      scope: `EVM:${LEDGER_ADDR}`,
      chainId: '56',
      source: 'BSC_RPC',
      fetchedAt: '2026-11-28T00:00:00Z',
      bnbPriceUsd: '600',
      solPriceUsd: '140',
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '9.9',
          decimals: 18,
          valueUsd: '5940',
          holders: null,
          holdersConfidence: null,
        },
      ],
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByTestId('wallet-holdings-mismatch')).toBeTruthy());
    expect(screen.getByText('HOLDINGS_SOURCE_MISMATCH')).toBeTruthy();
    expect(screen.queryByText('$5940.000000')).toBeNull();
    expect(screen.queryByText(/0xe119/i)).toBeNull();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB —')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.queryByText('$600')).toBeNull();
    expect(screen.queryByText('$140')).toBeNull();
  });

  it('uses status.addresses Solana address when activeChain is solana and renders both official prices from a single holdings request', async () => {
    useWalletUiStore.setState({ activeChain: 'solana' });
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: SOL_ADDR,
      scope: `SOLANA:${SOL_ADDR}`,
      chainId: 'CT_501',
      source: 'SOLANA_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-11-28T00:00:00Z',
      bnbPriceUsd: '554.86',
      solPriceUsd: '71.66',
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'SOL',
          name: 'Solana',
          contractAddress: null,
          balance: '2',
          decimals: 9,
          valueUsd: '400',
          holders: null,
          holdersConfidence: null,
        },
      ],
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByText('7xKXtg...gAsU')).toBeTruthy());
    await waitFor(() => expect(screen.getAllByText('$400.000000').length).toBeGreaterThan(0));
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $554.86')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $71.66')).toBeTruthy();
    expect(holdingsSpy).toHaveBeenCalledTimes(1);
    expect(holdingsSpy).toHaveBeenCalledWith('solana');
  });

  it('renders em-dash and never $0 when solPriceUsd is null on BSC holdings', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: BSC_ADDR,
      scope: `EVM:${BSC_ADDR}`,
      chainId: '56',
      source: 'BSC_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-11-28T00:00:00Z',
      bnbPriceUsd: '554.86',
      solPriceUsd: null,
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '1',
          decimals: 18,
          valueUsd: '554.86',
          holders: null,
          holdersConfidence: null,
        },
      ],
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() =>
      expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $554.86')).toBeTruthy(),
    );
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();
    expect(holdingsSpy).toHaveBeenCalledTimes(1);
  });

  it('renders em-dash and never $0 when prices are missing or non-finite on Solana holdings', async () => {
    useWalletUiStore.setState({ activeChain: 'solana' });
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: SOL_ADDR,
      scope: `SOLANA:${SOL_ADDR}`,
      chainId: 'CT_501',
      source: 'SOLANA_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-11-28T00:00:00Z',
      bnbPriceUsd: 'NaN',
      solPriceUsd: undefined as unknown as null,
      holdersSnapshot: null,
      failures: [],
      assets: [],
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByText('7xKXtg...gAsU')).toBeTruthy());
    await waitFor(() => expect(holdingsSpy).toHaveBeenCalledTimes(1));
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB —')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();
  });

  it('renders https holding imageUrl with TokenAvatar and falls back to glyph on error or null', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: BSC_ADDR,
      scope: `EVM:${BSC_ADDR}`,
      chainId: '56',
      source: 'BSC_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-11-27T00:00:00Z',
      bnbPriceUsd: '600',
      solPriceUsd: '71.66',
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '1',
          decimals: 18,
          valueUsd: '600',
          holders: null,
          holdersConfidence: null,
          imageUrl: 'https://cdn.dexscreener.com/cms/images/wbnb.png',
        },
        {
          kind: 'TOKEN',
          symbol: 'USDT',
          name: 'Tether USD',
          contractAddress: '0x55d398326f99059ff775485246999027b3197955',
          balance: '25',
          decimals: 18,
          valueUsd: '25',
          holders: null,
          holdersConfidence: null,
          imageUrl: null,
        },
        {
          kind: 'TOKEN',
          symbol: 'AGE',
          name: 'Agent',
          contractAddress: '0x2222222222222222222222222222222222222222',
          balance: '10',
          decimals: 18,
          valueUsd: null,
          holders: null,
          holdersConfidence: null,
          imageUrl: 'http://insecure.example/age.png',
        },
      ],
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByTestId('holding-asset-avatar-img')).toBeTruthy());

    const img = screen.getByTestId('holding-asset-avatar-img');
    expect(img.props.source).toEqual({ uri: 'https://cdn.dexscreener.com/cms/images/wbnb.png' });
    const usdtImg = screen.getByTestId('holding-asset-avatar-official-usdt-img');
    expect(usdtImg.props.source).toBe(USDT_ICON_ASSET);
    expect(screen.getAllByTestId('holding-asset-avatar-fallback')).toHaveLength(1);
    expect(screen.queryByText('₮')).toBeNull();

    await fireEvent(img, 'error');
    expect(screen.queryByTestId('holding-asset-avatar-img')).toBeNull();
    expect(screen.getAllByTestId('holding-asset-avatar-fallback')).toHaveLength(2);
    expect(screen.getByTestId('holding-asset-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );
    const nativeIcons = screen.getAllByTestId('holding-asset-avatar-native-chain-img');
    expect(nativeIcons).toHaveLength(1);
    expect(nativeIcons[0]?.props.source).toBe(CHAIN_ICON_ASSETS.bsc);
  });

  it('keeps home swap shortcut (not scan) and opens default active-chain official USDT swap pair', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    const trendingSpy = jest.spyOn(marketApi, 'trendingTokens');

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByText('兑换')).toBeTruthy());
    expect(screen.queryByText('扫码')).toBeNull();

    await fireEvent.press(screen.getByTestId('wallet-action-swap'));
    await waitFor(() => expect(useWalletUiStore.getState().quickBuyTarget?.symbol).toBe('USDT'));
    expect(useWalletUiStore.getState().quickBuyTarget?.address).toBe(
      '0x55d398326f99059fF775485246999027B3197955',
    );
    expect(trendingSpy).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('wallet-action-send'));
    expect(router.push).toHaveBeenCalledWith('/send');
    await fireEvent.press(screen.getByTestId('wallet-action-receive'));
    expect(router.push).toHaveBeenCalledWith('/receive');
    await fireEvent.press(screen.getByTestId('wallet-action-strategy'));
    expect(router.push).toHaveBeenCalledWith('/radar');
  });

  it('shows full-height centered page loading while initial /wallet/status is pending', async () => {
    jest.spyOn(walletApi, 'status').mockImplementation(() => new Promise(() => {}));

    const screen = await renderWithProviders(<WalletDashboardView />);
    const loader = screen.getByTestId('wallet-home-loading');
    const loaderStyle = StyleSheet.flatten(loader.props.style);

    expect(loaderStyle.flex).toBe(1);
    expect(loaderStyle.alignItems).toBe('center');
    expect(loaderStyle.justifyContent).toBe('center');
    expect(screen.queryByTestId('wallet-unconnected-card')).toBeNull();
  });

  it('keeps centered assets loading while connected holdings are pending and shows gentle retryable fallback without raw error codes on initial failure', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    const sessionsSpy = jest.spyOn(sniperApi, 'sessions');

    let rejectHoldings!: (err: unknown) => void;
    const holdingsSpy = jest
      .spyOn(walletApi, 'holdings')
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectHoldings = reject;
          }),
      )
      .mockResolvedValueOnce({
        address: BSC_ADDR,
        scope: `EVM:${BSC_ADDR}`,
        chainId: '56',
        source: 'BSC_RPC',
        addressSource: 'WALLET_STATUS_ADDRESSES',
        fetchedAt: '2026-11-28T00:00:00Z',
        bnbPriceUsd: '600',
        solPriceUsd: '71.66',
        holdersSnapshot: null,
        failures: [],
        assets: [
          {
            kind: 'NATIVE',
            symbol: 'BNB',
            name: 'BNB',
            contractAddress: null,
            balance: '0.5',
            decimals: 18,
            valueUsd: '300',
            holders: null,
            holdersConfidence: null,
          },
        ],
      });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByTestId('wallet-assets-loading')).toBeTruthy());

    const sectionLoaderStyle = StyleSheet.flatten(
      screen.getByTestId('wallet-assets-loading').props.style,
    );
    expect(sectionLoaderStyle.alignItems).toBe('center');
    expect(sectionLoaderStyle.justifyContent).toBe('center');
    expect(screen.getByText('已连接真实钱包地址 · 等待读取链上持仓')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB —')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(sessionsSpy).not.toHaveBeenCalled();

    await act(async () => {
      rejectHoldings(
        new AppApiError('Chain RPC read failed or timed out', {
          code: 'TOKEN_RPC_ERROR',
          status: 502,
        }),
      );
    });

    await waitFor(() => expect(screen.getByTestId('wallet-holdings-error')).toBeTruthy());
    expect(screen.getByText('暂未获取到最新持仓')).toBeTruthy();
    expect(screen.queryByText('TOKEN_RPC_ERROR')).toBeNull();
    expect(screen.queryByText('Chain RPC read failed or timed out')).toBeNull();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();
    expect(screen.queryByText(/0 BNB/)).toBeNull();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB —')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(screen.getAllByText('$300.000000').length).toBeGreaterThan(0));
    expect(screen.queryByTestId('wallet-holdings-error')).toBeNull();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $600')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $71.66')).toBeTruthy();
    expect(holdingsSpy).toHaveBeenCalledTimes(2);
    expect(sessionsSpy).not.toHaveBeenCalled();
  });

  it('keeps last-good verified holdings and native price pills when a subsequent holdings refetch fails with 502 TOKEN_RPC_ERROR', async () => {
    const originalFetchedAt = recentFetchedAt(20_000);
    const retriedFetchedAt = recentFetchedAt(1_000);
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    const holdingsSpy = jest
      .spyOn(walletApi, 'holdings')
      .mockResolvedValueOnce({
        address: BSC_ADDR,
        scope: `EVM:${BSC_ADDR}`,
        chainId: '56',
        source: 'BSC_RPC',
        addressSource: 'WALLET_STATUS_ADDRESSES',
        coverage: 'NATIVE_ONLY',
        fetchedAt: originalFetchedAt,
        stale: false,
        refreshError: null,
        maxAgeMs: 180_000,
        bnbPriceUsd: '554.86',
        solPriceUsd: '71.66',
        holdersSnapshot: null,
        failures: [],
        assets: [
          {
            kind: 'NATIVE',
            symbol: 'BNB',
            name: 'BNB',
            contractAddress: null,
            balance: '1.5',
            decimals: 18,
            valueUsd: '832.29',
            holders: null,
            holdersConfidence: null,
          },
        ],
      })
      .mockRejectedValueOnce(
        new AppApiError('Chain RPC read failed or timed out', {
          code: 'TOKEN_RPC_ERROR',
          status: 502,
        }),
      )
      .mockResolvedValueOnce({
        address: BSC_ADDR,
        scope: `EVM:${BSC_ADDR}`,
        chainId: '56',
        source: 'BSC_RPC',
        addressSource: 'WALLET_STATUS_ADDRESSES',
        coverage: 'NATIVE_ONLY',
        fetchedAt: retriedFetchedAt,
        stale: false,
        refreshError: null,
        maxAgeMs: 180_000,
        bnbPriceUsd: '560.00',
        solPriceUsd: '72.00',
        holdersSnapshot: null,
        failures: [],
        assets: [
          {
            kind: 'NATIVE',
            symbol: 'BNB',
            name: 'BNB',
            contractAddress: null,
            balance: '2',
            decimals: 18,
            valueUsd: '1120',
            holders: null,
            holdersConfidence: null,
          },
        ],
      });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getAllByText('$832.290000').length).toBeGreaterThan(0));
    expect(screen.getByText('1.5 BNB')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $554.86')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $71.66')).toBeTruthy();
    expect(screen.queryByTestId('wallet-holdings-stale-banner')).toBeNull();

    const bscHoldingsKey = walletKeys.holdings('bsc', `EVM:${BSC_ADDR}`);
    await act(async () => {
      await screen.queryClient.refetchQueries({ queryKey: bscHoldingsKey });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    await waitFor(() => expect(screen.getByTestId('wallet-holdings-stale-banner')).toBeTruthy());
    expect(holdingsSpy).toHaveBeenCalledTimes(2);
    expect(screen.queryClient.getQueryState(bscHoldingsKey)?.status).toBe('error');
    expect(screen.getAllByText('$832.290000').length).toBeGreaterThan(0);
    expect(screen.getByText('1.5 BNB')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $554.86')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $71.66')).toBeTruthy();
    expect(screen.getByText('持仓刷新失败，当前展示上次已验证快照')).toBeTruthy();
    expect(screen.getByText(sampledAtLabel(originalFetchedAt))).toBeTruthy();
    expect(screen.queryByText(sampledAtLabel(retriedFetchedAt))).toBeNull();
    expect(screen.getByTestId('wallet-holdings-stale-retry')).toBeTruthy();
    expect(screen.queryByTestId('wallet-holdings-error')).toBeNull();
    expect(screen.queryByTestId('wallet-assets-loading')).toBeNull();
    expect(screen.queryByText('TOKEN_RPC_ERROR')).toBeNull();
    expect(screen.queryByText('Chain RPC read failed or timed out')).toBeNull();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();

    await fireEvent.press(screen.getByTestId('wallet-holdings-stale-retry'));
    await waitFor(() => expect(screen.getAllByText('$1,120.000000').length).toBeGreaterThan(0));
    expect(holdingsSpy).toHaveBeenCalledTimes(3);
    expect(screen.getByText('2 BNB')).toBeTruthy();
    expect(screen.queryByTestId('wallet-holdings-stale-banner')).toBeNull();
    expect(screen.queryByText(sampledAtLabel(originalFetchedAt))).toBeNull();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $560')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $72')).toBeTruthy();
  });

  it('shows stale refresh-error banner from M4 HTTP 200 payload (stale/refreshError) without query error, preserves null quotes as em-dash, and clears on fresh retry', async () => {
    const originalFetchedAt = recentFetchedAt(20_000);
    const retriedFetchedAt = recentFetchedAt(1_000);
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    const holdingsSpy = jest
      .spyOn(walletApi, 'holdings')
      .mockResolvedValueOnce({
        address: BSC_ADDR,
        scope: `EVM:${BSC_ADDR}`,
        chainId: '56',
        source: 'BSC_RPC',
        addressSource: 'WALLET_STATUS_ADDRESSES',
        coverage: 'NATIVE_ONLY',
        fetchedAt: originalFetchedAt,
        stale: true,
        refreshError: 'TOKEN_RPC_RATE_LIMITED',
        maxAgeMs: 180_000,
        bnbPriceUsd: null,
        solPriceUsd: null,
        holdersSnapshot: null,
        failures: [],
        assets: [
          {
            kind: 'NATIVE',
            symbol: 'BNB',
            name: 'BNB',
            contractAddress: null,
            balance: '1.25',
            decimals: 18,
            valueUsd: null,
            holders: null,
            holdersConfidence: null,
          },
        ],
      })
      .mockResolvedValueOnce({
        address: BSC_ADDR,
        scope: `EVM:${BSC_ADDR}`,
        chainId: '56',
        source: 'BSC_RPC',
        addressSource: 'WALLET_STATUS_ADDRESSES',
        coverage: 'NATIVE_ONLY',
        fetchedAt: retriedFetchedAt,
        stale: false,
        refreshError: null,
        maxAgeMs: 180_000,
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
            balance: '1.25',
            decimals: 18,
            valueUsd: '750',
            holders: null,
            holdersConfidence: null,
          },
        ],
      });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByTestId('wallet-holdings-stale-banner')).toBeTruthy());
    expect(screen.getByText('1.25 BNB')).toBeTruthy();
    expect(screen.getByText('持仓刷新失败，当前展示上次已验证快照')).toBeTruthy();
    expect(screen.getByText(sampledAtLabel(originalFetchedAt))).toBeTruthy();
    expect(screen.queryByText(sampledAtLabel(retriedFetchedAt))).toBeNull();
    expect(screen.queryByText('TOKEN_RPC_RATE_LIMITED')).toBeNull();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB —')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();

    await fireEvent.press(screen.getByTestId('wallet-holdings-stale-retry'));
    await waitFor(() => expect(screen.getAllByText('$750.000000').length).toBeGreaterThan(0));
    expect(holdingsSpy).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('wallet-holdings-stale-banner')).toBeNull();
    expect(screen.queryByText(sampledAtLabel(originalFetchedAt))).toBeNull();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $600')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();
  });

  it('automatically marks a fresh snapshot expired after maxAgeMs (180000ms from fetchedAt) on local clock and clears after fresh retry', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-29T03:00:00.000Z') });
    let screen: Awaited<ReturnType<typeof renderWithProviders>> | undefined;
    const flushShortTimers = async (ms = 10) => {
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        jest.advanceTimersByTime(ms);
      });
    };
    const flushUntil = async (assertion: () => void, maxElapsedMs = 300) => {
      let elapsed = 0;
      let lastError: unknown;
      while (elapsed <= maxElapsedMs) {
        try {
          assertion();
          return;
        } catch (err) {
          lastError = err;
        }
        await flushShortTimers(10);
        elapsed += 10;
      }
      throw lastError;
    };

    const staleSnapshot: WalletHoldings = {
      address: BSC_ADDR,
      scope: `EVM:${BSC_ADDR}`,
      chainId: '56',
      source: 'BSC_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      coverage: 'NATIVE_ONLY',
      fetchedAt: '2026-11-29T03:00:00.000Z',
      stale: false,
      refreshError: null,
      maxAgeMs: 180_000,
      bnbPriceUsd: '554.86',
      solPriceUsd: '71.66',
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '1.5',
          decimals: 18,
          valueUsd: '832.29',
          holders: null,
          holdersConfidence: null,
        },
      ],
    };
    const freshSnapshot: WalletHoldings = {
      ...staleSnapshot,
      fetchedAt: '2026-11-29T03:03:00.000Z',
      bnbPriceUsd: '555.00',
      solPriceUsd: '72.00',
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '1.5',
          decimals: 18,
          valueUsd: '832.5',
          holders: null,
          holdersConfidence: null,
        },
      ],
    };

    try {
      jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
      // Clock expiry aligns with holdings staleTime (180s). Keep returning the
      // original snapshot until the test explicitly opts into a fresh retry so
      // an automatic refetch cannot swallow the expired-banner assertion.
      let serveFreshSnapshot = false;
      const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockImplementation(() =>
        Promise.resolve(serveFreshSnapshot ? freshSnapshot : staleSnapshot),
      );

      screen = await renderWithProviders(<WalletDashboardView />);
      // Do not use waitFor here: with fake timers it can advance the 180s expiry timer.
      await flushUntil(() => {
        expect(screen!.getAllByText('$832.290000').length).toBeGreaterThan(0);
      });
      expect(screen.queryByTestId('wallet-holdings-stale-banner')).toBeNull();

      const expiresAt = Date.parse('2026-11-29T03:00:00.000Z') + 180_000;
      const msUntilExpiry = expiresAt - Date.now();
      expect(msUntilExpiry).toBeGreaterThan(1);

      await act(async () => {
        jest.advanceTimersByTime(msUntilExpiry - 1);
        await Promise.resolve();
      });
      expect(Date.now()).toBe(expiresAt - 1);
      expect(screen.queryByTestId('wallet-holdings-stale-banner')).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(1);
        await Promise.resolve();
      });
      expect(Date.now()).toBe(expiresAt);
      expect(screen.getByTestId('wallet-holdings-stale-banner')).toBeTruthy();
      expect(screen.getByText('持仓快照已过期，当前展示上次已验证快照')).toBeTruthy();
      expect(screen.getByText(sampledAtLabel('2026-11-29T03:00:00.000Z'))).toBeTruthy();
      expect(screen.queryByText(sampledAtLabel('2026-11-29T03:03:00.000Z'))).toBeNull();

      const callsWhenExpired = holdingsSpy.mock.calls.length;
      serveFreshSnapshot = true;
      await fireEvent.press(screen.getByTestId('wallet-holdings-stale-retry'));
      await flushUntil(() => {
        expect(screen!.getAllByText('$832.500000').length).toBeGreaterThan(0);
      });
      expect(holdingsSpy.mock.calls.length).toBeGreaterThan(callsWhenExpired);
      expect(screen.queryByTestId('wallet-holdings-stale-banner')).toBeNull();
      expect(screen.queryByText(sampledAtLabel('2026-11-29T03:00:00.000Z'))).toBeNull();
    } finally {
      screen?.unmount();
      jest.useRealTimers();
    }
  });

  it('does not reuse BSC last-good holdings on Solana when switching chains and Solana initial fetch fails', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    jest.spyOn(walletApi, 'holdings').mockImplementation((chain) => {
      if (chain === 'solana') {
        return Promise.reject(
          new AppApiError('Chain RPC read failed or timed out', {
            code: 'TOKEN_RPC_ERROR',
            status: 502,
          }),
        );
      }
      return Promise.resolve({
        address: BSC_ADDR,
        scope: `EVM:${BSC_ADDR}`,
        chainId: '56',
        source: 'BSC_RPC',
        addressSource: 'WALLET_STATUS_ADDRESSES',
        fetchedAt: '2026-11-28T00:00:00Z',
        bnbPriceUsd: '554.86',
        solPriceUsd: '71.66',
        holdersSnapshot: null,
        failures: [],
        assets: [
          {
            kind: 'NATIVE',
            symbol: 'BNB',
            name: 'BNB',
            contractAddress: null,
            balance: '1.5',
            decimals: 18,
            valueUsd: '832.29',
            holders: null,
            holdersConfidence: null,
          },
        ],
      });
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByText('1.5 BNB')).toBeTruthy());

    await act(async () => {
      useWalletUiStore.setState({ activeChain: 'solana' });
    });

    await waitFor(() => expect(screen.getByTestId('wallet-holdings-error')).toBeTruthy());
    expect(screen.queryByText('1.5 BNB')).toBeNull();
    expect(screen.queryByText('$832.290000')).toBeNull();
    expect(screen.queryByText('TOKEN_RPC_ERROR')).toBeNull();
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB —')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();
  });

  it('updates sampled-at time when retry returns a newer snapshot that is still stale, and hides sampled-at when fetchedAt is unparseable', async () => {
    const firstFetchedAt = '2026-11-29T03:00:00.000Z';
    const secondFetchedAt = '2026-11-29T03:04:00.000Z';
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    const holdingsSpy = jest
      .spyOn(walletApi, 'holdings')
      .mockResolvedValueOnce({
        address: BSC_ADDR,
        scope: `EVM:${BSC_ADDR}`,
        chainId: '56',
        source: 'BSC_RPC',
        addressSource: 'WALLET_STATUS_ADDRESSES',
        coverage: 'NATIVE_ONLY',
        fetchedAt: firstFetchedAt,
        stale: true,
        refreshError: 'TOKEN_RPC_RATE_LIMITED',
        maxAgeMs: 180_000,
        bnbPriceUsd: '554.86',
        solPriceUsd: '71.66',
        holdersSnapshot: null,
        failures: [],
        assets: [
          {
            kind: 'NATIVE',
            symbol: 'BNB',
            name: 'BNB',
            contractAddress: null,
            balance: '1.5',
            decimals: 18,
            valueUsd: '832.29',
            holders: null,
            holdersConfidence: null,
          },
        ],
      })
      .mockResolvedValueOnce({
        address: BSC_ADDR,
        scope: `EVM:${BSC_ADDR}`,
        chainId: '56',
        source: 'BSC_RPC',
        addressSource: 'WALLET_STATUS_ADDRESSES',
        coverage: 'NATIVE_ONLY',
        fetchedAt: secondFetchedAt,
        stale: true,
        refreshError: 'TOKEN_RPC_RATE_LIMITED',
        maxAgeMs: 180_000,
        bnbPriceUsd: '560.00',
        solPriceUsd: '72.00',
        holdersSnapshot: null,
        failures: [],
        assets: [
          {
            kind: 'NATIVE',
            symbol: 'BNB',
            name: 'BNB',
            contractAddress: null,
            balance: '1.5',
            decimals: 18,
            valueUsd: '840',
            holders: null,
            holdersConfidence: null,
          },
        ],
      })
      .mockResolvedValueOnce({
        address: BSC_ADDR,
        scope: `EVM:${BSC_ADDR}`,
        chainId: '56',
        source: 'BSC_RPC',
        addressSource: 'WALLET_STATUS_ADDRESSES',
        coverage: 'NATIVE_ONLY',
        fetchedAt: 'invalid-timestamp',
        stale: true,
        refreshError: 'TOKEN_RPC_RATE_LIMITED',
        maxAgeMs: 180_000,
        bnbPriceUsd: '560.00',
        solPriceUsd: '72.00',
        holdersSnapshot: null,
        failures: [],
        assets: [
          {
            kind: 'NATIVE',
            symbol: 'BNB',
            name: 'BNB',
            contractAddress: null,
            balance: '1.5',
            decimals: 18,
            valueUsd: '840',
            holders: null,
            holdersConfidence: null,
          },
        ],
      });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByTestId('wallet-holdings-stale-banner')).toBeTruthy());
    expect(screen.getByText(sampledAtLabel(firstFetchedAt))).toBeTruthy();

    // Retry returns a newer snapshot that is still stale -> sampled-at updates to new fetchedAt
    await fireEvent.press(screen.getByTestId('wallet-holdings-stale-retry'));
    await waitFor(() => expect(screen.getByText(sampledAtLabel(secondFetchedAt))).toBeTruthy());
    expect(holdingsSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('wallet-holdings-stale-banner')).toBeTruthy();
    expect(screen.queryByText(sampledAtLabel(firstFetchedAt))).toBeNull();

    // Retry returns stale snapshot with unparseable fetchedAt -> banner stays, sampled-at row hides
    await fireEvent.press(screen.getByTestId('wallet-holdings-stale-retry'));
    await waitFor(() => expect(holdingsSpy).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByTestId('wallet-holdings-stale-fetched-at')).toBeNull());
    expect(screen.getByTestId('wallet-holdings-stale-banner')).toBeTruthy();
  });

  it('shows the expired banner immediately on mount when cached holdings are already past maxAgeMs', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-29T03:05:00.000Z') });
    const queryClient = createQueryClient();
    queryClient.setDefaultOptions({
      queries: { retry: false, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    });
    let screen: Awaited<ReturnType<typeof render>> | undefined;
    try {
      const expiredHoldings: WalletHoldings = {
        address: BSC_ADDR,
        scope: `EVM:${BSC_ADDR}`,
        chainId: '56',
        source: 'BSC_RPC',
        addressSource: 'WALLET_STATUS_ADDRESSES',
        coverage: 'NATIVE_ONLY',
        fetchedAt: '2026-11-29T03:00:00.000Z',
        stale: false,
        refreshError: null,
        maxAgeMs: 180_000,
        bnbPriceUsd: '554.86',
        solPriceUsd: '71.66',
        holdersSnapshot: null,
        failures: [],
        assets: [
          {
            kind: 'NATIVE',
            symbol: 'BNB',
            name: 'BNB',
            contractAddress: null,
            balance: '1.5',
            decimals: 18,
            valueUsd: '832.29',
            holders: null,
            holdersConfidence: null,
          },
        ],
      };
      // Pre-seed TanStack Query cache to simulate remounting Home with an already-expired snapshot.
      queryClient.setQueryData(walletKeys.status(), CONNECTED_STATUS);
      queryClient.setQueryData(walletKeys.holdings('bsc', `EVM:${BSC_ADDR}`), expiredHoldings);
      jest.spyOn(walletApi, 'status').mockImplementation(() => new Promise(() => {}));
      jest.spyOn(walletApi, 'holdings').mockImplementation(() => new Promise(() => {}));

      screen = await render(
        <QueryClientProvider client={queryClient}>
          <WalletDashboardView />
        </QueryClientProvider>,
      );

      // Expired banner must already be visible on the very first paint without advancing any timeout ticks.
      expect(screen.getByTestId('wallet-holdings-stale-banner')).toBeTruthy();
      expect(screen.getByText('持仓快照已过期，当前展示上次已验证快照')).toBeTruthy();
      expect(screen.getByText(sampledAtLabel('2026-11-29T03:00:00.000Z'))).toBeTruthy();
    } finally {
      if (screen) await screen.unmount();
      queryClient.clear();
      jest.useRealTimers();
    }
  });

  it('populates hero official BNB/SOL pills from GET /market/native-prices when UNCONNECTED without calling holdings', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    const holdingsSpy = jest.spyOn(walletApi, 'holdings');
    const nativePricesSpy = jest.spyOn(walletApi, 'nativePrices').mockResolvedValue({
      source: 'CHAINLINK',
      quoteChain: 'bsc',
      bnbPriceUsd: '612.3456',
      solPriceUsd: '145.67',
      fetchedAt: '2026-12-02T00:00:00.000Z',
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() =>
      expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $612.3456')).toBeTruthy(),
    );
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $145.67')).toBeTruthy();
    expect(screen.getByTestId('wallet-unconnected-card')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByTestId('wallet-native-prices-error')).toBeNull();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();
    expect(nativePricesSpy).toHaveBeenCalledTimes(1);
    expect(holdingsSpy).not.toHaveBeenCalled();
  });

  it('keeps em-dash for null feed and shows retryable localized failure on 409 TOKEN_RPC_UNSET and 502 NATIVE_PRICES_UNAVAILABLE when UNCONNECTED', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    const holdingsSpy = jest.spyOn(walletApi, 'holdings');
    const nativePricesSpy = jest
      .spyOn(walletApi, 'nativePrices')
      .mockRejectedValueOnce(
        new AppApiError('Configure this chain RPC on the local server', {
          code: 'TOKEN_RPC_UNSET',
          status: 409,
        }),
      )
      .mockRejectedValueOnce(
        new AppApiError('Official native USD prices are unavailable', {
          code: 'NATIVE_PRICES_UNAVAILABLE',
          status: 502,
        }),
      )
      .mockResolvedValueOnce({
        source: 'CHAINLINK',
        quoteChain: 'bsc',
        bnbPriceUsd: '610.50',
        solPriceUsd: null,
        fetchedAt: '2026-12-02T00:01:00.000Z',
      });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByTestId('wallet-native-prices-error')).toBeTruthy());
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB —')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.getByText('未配置 BSC RPC，暂无法获取官方单价')).toBeTruthy();
    expect(screen.queryByText('TOKEN_RPC_UNSET')).toBeNull();
    expect(screen.queryByText('WALLET_NOT_CONNECTED')).toBeNull();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();
    expect(holdingsSpy).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('wallet-native-prices-retry'));
    await waitFor(() => expect(screen.getByText('官方单价暂不可用，请稍后重试')).toBeTruthy());
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB —')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.queryByText('NATIVE_PRICES_UNAVAILABLE')).toBeNull();

    await fireEvent.press(screen.getByTestId('wallet-native-prices-retry'));
    await waitFor(() =>
      expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $610.5')).toBeTruthy(),
    );
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.queryByTestId('wallet-native-prices-error')).toBeNull();
    expect(screen.queryByText(/\$0(\.0+)?\b/)).toBeNull();
    expect(nativePricesSpy).toHaveBeenCalledTimes(3);
  });

  it('renders localized English native-prices failure copy without raw error codes', async () => {
    usePreferencesStore.setState({ locale: 'en-US' });
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    jest.spyOn(walletApi, 'nativePrices').mockRejectedValueOnce(
      new AppApiError('Official native USD prices are unavailable', {
        code: 'NATIVE_PRICES_UNAVAILABLE',
        status: 502,
      }),
    );

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByText('Official prices temporarily unavailable')).toBeTruthy());
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB —')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL —')).toBeTruthy();
    expect(screen.queryByText('NATIVE_PRICES_UNAVAILABLE')).toBeNull();
  });

  it('prioritizes non-null holdings prices when CONNECTED and falls back to native-prices only for missing quote without losing holdings', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: BSC_ADDR,
      scope: `EVM:${BSC_ADDR}`,
      chainId: '56',
      source: 'BSC_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-12-02T00:00:00.000Z',
      bnbPriceUsd: '554.86',
      solPriceUsd: null,
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '1.5',
          decimals: 18,
          valueUsd: '832.29',
          holders: null,
          holdersConfidence: null,
        },
      ],
    });
    const nativePricesSpy = jest.spyOn(walletApi, 'nativePrices').mockResolvedValue({
      source: 'CHAINLINK',
      quoteChain: 'bsc',
      bnbPriceUsd: '560.00',
      solPriceUsd: '142.50',
      fetchedAt: '2026-12-02T00:00:05.000Z',
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getAllByText('$832.290000').length).toBeGreaterThan(0));
    await waitFor(() =>
      expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $142.5')).toBeTruthy(),
    );
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $554.86')).toBeTruthy();
    expect(screen.getByText('1.5 BNB')).toBeTruthy();
    expect(screen.getByTestId('wallet-hero-address-chip')).toBeTruthy();
    expect(holdingsSpy).toHaveBeenCalledTimes(1);
    expect(nativePricesSpy).toHaveBeenCalledTimes(1);
  });

  it('skips redundant /market/native-prices call when CONNECTED holdings already provides both non-null official prices', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    const nativePricesSpy = jest.spyOn(walletApi, 'nativePrices');
    jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      address: BSC_ADDR,
      scope: `EVM:${BSC_ADDR}`,
      chainId: '56',
      source: 'BSC_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      fetchedAt: '2026-12-02T00:00:00.000Z',
      bnbPriceUsd: '554.86',
      solPriceUsd: '71.66',
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '1',
          decimals: 18,
          valueUsd: '554.86',
          holders: null,
          holdersConfidence: null,
        },
      ],
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getAllByText('$554.860000').length).toBeGreaterThan(0));
    expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $554.86')).toBeTruthy();
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $71.66')).toBeTruthy();
    expect(nativePricesSpy).not.toHaveBeenCalled();
  });

  it('fills hero pills from /market/native-prices when CONNECTED holdings fails with 409 WALLET_NOT_CONNECTED', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_STATUS);
    jest.spyOn(walletApi, 'holdings').mockRejectedValue(
      new AppApiError('Wallet not connected', { code: 'WALLET_NOT_CONNECTED', status: 409 }),
    );
    const nativePricesSpy = jest.spyOn(walletApi, 'nativePrices').mockResolvedValue({
      source: 'CHAINLINK',
      quoteChain: 'bsc',
      bnbPriceUsd: '615.00',
      solPriceUsd: '148.25',
      fetchedAt: '2026-12-02T00:00:00.000Z',
    });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByTestId('wallet-holdings-error')).toBeTruthy());
    await waitFor(() =>
      expect(within(screen.getByTestId('wallet-native-price-bnb')).getByText('BNB $615')).toBeTruthy(),
    );
    expect(within(screen.getByTestId('wallet-native-price-sol')).getByText('SOL $148.25')).toBeTruthy();
    expect(screen.queryByTestId('wallet-native-prices-error')).toBeNull();
    expect(nativePricesSpy).toHaveBeenCalledTimes(1);
  });

  it('exposes the Activity & Run Logs entry on Home and routes to /activity', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });

    const screen = await renderWithProviders(<WalletDashboardView />);
    await waitFor(() => expect(screen.getByTestId('wallet-activity-entry-btn')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('wallet-activity-entry-btn'));
    expect(router.push).toHaveBeenCalledWith('/activity');
  });
});
