import { fireEvent, waitFor, within } from '@testing-library/react-native';
import type {
  MarketQuote,
  MarketSwapResult,
  MarketToken,
  WalletHoldings,
  WalletStatus,
} from '@snk/contracts';
import { CHAIN_ICON_ASSETS } from '@/components/ui/ChainIcon';
import {
  OFFICIAL_BSC_USDT_ADDRESS,
  OFFICIAL_SOLANA_USDT_MINT,
  USDT_ICON_ASSET,
} from '@/components/ui/UsdtIcon';
import { createOfficialUsdtTarget } from '@/features/market/utils/officialTokens';
import { AppApiError } from '@/core/http/apiError';
import { marketApi } from '@/features/market/api/marketApi';
import { walletApi } from '@/features/wallet/api/walletApi';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { renderWithProviders } from '@/test/render';
import { QuickBuySheet } from './QuickBuySheet';

const CAKE_ADDRESS = '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82';
const SOL_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const WSOL_MINT = 'So11111111111111111111111111111111111111112';

const BSC_HOLDINGS: WalletHoldings = {
  address: '0xe119136669ebbcfee2e7192176f15771f0eb5df0',
  scope: 'EVM:0xe119136669ebbcfee2e7192176f15771f0eb5df0',
  chainId: '56',
  source: 'BSC_RPC',
  addressSource: 'WALLET_STATUS_ADDRESSES',
  fetchedAt: '2026-11-27T10:48:00Z',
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
      balance: '0.002704393986789378',
      decimals: 18,
      valueUsd: '1.62',
      holders: null,
      holdersConfidence: null,
    },
  ],
};

const CONNECTED_BSC_STATUS: WalletStatus = {
  status: 'CONNECTED',
  login: null,
  addresses: [
    {
      binanceChainId: '56',
      chainName: 'BNB Smart Chain',
      address: BSC_HOLDINGS.address,
    },
  ],
};

const CAKE_TOKEN: MarketToken = {
  chain: 'bsc',
  address: CAKE_ADDRESS,
  symbol: 'Cake',
  name: 'PancakeSwap Token',
  decimals: 18,
  imageUrl: 'https://cdn.dexscreener.com/cms/images/cake.png',
  pair: null,
  sources: ['BSC_RPC_ERC20', 'DEXSCREENER'],
  fetchedAt: '2026-11-27T10:48:00Z',
};

const CAKE_QUOTE: MarketQuote = {
  chain: 'bsc',
  tokenAddress: CAKE_ADDRESS,
  tokenSymbol: 'Cake',
  tokenDecimals: 18,
  payAsset: 'BNB',
  payAmount: '0.001',
  outAmount: '0.35245069820160752',
  outAmountRaw: '352450698201607520',
  minOutAmount: '0.350688444710599482',
  feeAmount: null,
  dex: 'PANCAKESWAP_V2',
  routerOrPool: '0x10ed43c718714eb63d5aa57b78b54704e256024e',
  pairAddress: '0x0ed7e52944161450477ee417de9cd3a859b14fd0',
  path: ['0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', CAKE_ADDRESS],
  source: 'BSC_RPC_PANCAKE_V2_GETAMOUNTSOUT',
  blockNumber: '0x2b3c4d',
  fetchedAt: '2026-11-27T10:48:01Z',
  expiresAt: '2026-11-27T10:48:16Z',
  warning: 'Router mathematical output excludes unknown token transfer taxes.',
  unsignedRoute: {
    available: true,
    chain: 'bsc',
    kind: 'EVM_CALL',
    to: '0x10ed43c718714eb63d5aa57b78b54704e256024e',
    valueWei: '1000000000000000',
    data: '0x7ff36ab5',
    minOutAmount: '0.350688444710599482',
    deadline: 1795690096,
    recipient: '0xe119136669ebbcfee2e7192176f15771f0eb5df0',
  },
};

const LIFI_FLY_CAKE_QUOTE: MarketQuote = {
  chain: 'bsc',
  tokenAddress: CAKE_ADDRESS,
  tokenSymbol: 'Cake',
  tokenDecimals: 18,
  payAsset: 'BNB',
  payAmount: '0.001',
  outAmount: '0.352839309994431191',
  outAmountRaw: '352839309994431191',
  minOutAmount: '0.351075113444459035',
  feeAmount: null,
  dex: 'LIFI',
  venue: 'fly',
  routerOrPool: '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE',
  pairAddress: '',
  path: ['0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', CAKE_ADDRESS],
  source: 'LIFI_V1_QUOTE',
  blockNumber: '',
  fetchedAt: '2026-11-27T12:10:49Z',
  expiresAt: '2026-11-27T12:11:04Z',
  warning: 'Li.Fi unsigned draft only; not broadcast. Platform/route fees unknown.',
  unsignedRoute: {
    available: true,
    chain: 'bsc',
    kind: 'EVM_CALL',
    to: '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE',
    valueWei: '1000000000000000',
    data: '0x12345678',
    minOutAmount: '0.351075113444459035',
    deadline: 1795695064,
    recipient: '0xe119136669ebbcfee2e7192176f15771f0eb5df0',
  },
};

const JUPITER_USDC_QUOTE: MarketQuote = {
  chain: 'solana',
  tokenAddress: SOL_USDC_MINT,
  tokenSymbol: 'USDC',
  tokenDecimals: 6,
  payAsset: 'SOL',
  payAmount: '0.01',
  outAmount: '0.733813',
  outAmountRaw: '733813',
  minOutAmount: '0.730143',
  feeAmount: '0.0001',
  feeAsset: WSOL_MINT,
  dex: 'JUPITER',
  routerOrPool: 'Jupiter',
  pairAddress: '',
  path: [WSOL_MINT, SOL_USDC_MINT],
  source: 'JUPITER_SWAP_V2_ORDER',
  blockNumber: '',
  fetchedAt: '2026-11-27T10:48:01Z',
  expiresAt: '2026-11-27T10:48:16Z',
  warning: 'Priority fees and tips are excluded.',
  unsignedRoute: {
    available: false,
    chain: 'solana',
    kind: 'UNAVAILABLE',
    recipient: null,
    transactionBase64: null,
    reason: 'SOLANA_WALLET_MISSING',
  },
};

describe('live swap QuickBuySheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    jest.spyOn(walletApi, 'status').mockResolvedValue(CONNECTED_BSC_STATUS);
    jest.spyOn(walletApi, 'holdings').mockResolvedValue(BSC_HOLDINGS);
    jest.spyOn(marketApi, 'resolveToken').mockRejectedValue(
      new AppApiError('Token metadata unavailable', { code: 'TOKEN_NOT_FOUND', status: 404 }),
    );
    jest.spyOn(marketApi, 'quoteSwap').mockRejectedValue(
      new AppApiError('No direct pool', { code: 'QUOTE_UNAVAILABLE', status: 409 }),
    );
    jest.spyOn(marketApi, 'submitSwap').mockRejectedValue(
      new AppApiError('EXECUTION_DISABLED; EXECUTOR_OFFLINE', {
        code: 'EXECUTION_CHANNEL_UNAVAILABLE',
        status: 409,
      }),
    );
    useWalletUiStore.setState({
      activeChain: 'bsc',
      selectedWalletScope: undefined,
      toastMessage: null,
      quickBuyTarget: {
        symbol: 'INIT',
        name: 'Initial Market Token',
        address: '0x2222222222222222222222222222222222222222',
        chain: 'bsc',
        priceUsd: '0.186',
        changePercent: 12.5,
        volumeUsd: 500000,
        imageUrl: 'https://gmgn.ai/external-res/init.webp',
      },
    });
  });

  it('exposes compact aggregators & inline slippage, strips developer copy, rejects gmgn.ai images, and guards balance', async () => {
    const submitSpy = jest.spyOn(marketApi, 'submitSwap');
    const screen = await renderWithProviders(<QuickBuySheet />);

    expect(screen.getByTestId('quickbuy-sheet-title').props.children).toBe('确认兑换');
    expect(screen.getByText('确认兑换 (0 BNB)')).toBeTruthy();
    expect(screen.getByTestId('quickbuy-fee-value').props.children).toBe('—');
    expect(screen.getByTestId('quickbuy-submit-btn').props.accessibilityState).toMatchObject({
      disabled: true,
    });

    // Connected BSC aggregators and compact inline slippage pills are always visible without tune toggle
    expect(screen.getByTestId('quickbuy-aggregator-bar')).toBeTruthy();
    expect(screen.getByTestId('quickbuy-agg-lifi-label').props.children).toBe('Li.Fi');
    expect(screen.getByTestId('quickbuy-agg-pancake-label').props.children).toBe('Pancake V2');
    expect(screen.getByTestId('quickbuy-slippage-0.2')).toBeTruthy();
    expect(screen.getByTestId('quickbuy-slippage-0.5')).toBeTruthy();
    expect(screen.getByTestId('quickbuy-slippage-1.0')).toBeTruthy();
    expect(screen.queryByLabelText('toggle-slippage')).toBeNull();

    // No developer/API jargon, unsigned route notes, execution notice, preview copy, or SoLana typo
    expect(screen.queryByText(/真实提交接口/)).toBeNull();
    expect(screen.queryByText(/Live Swap API/)).toBeNull();
    expect(screen.queryByText(/\/market\/swap/)).toBeNull();
    expect(screen.queryByText(/未签名路由/)).toBeNull();
    expect(screen.queryByTestId('quickbuy-execution-notice')).toBeNull();
    expect(screen.queryByTestId('quickbuy-unsigned-route-note')).toBeNull();
    expect(screen.queryByTestId('quickbuy-quote-source')).toBeNull();
    expect(screen.queryByTestId('quickbuy-estimate-note')).toBeNull();
    expect(screen.queryByText(/快速购买预演/)).toBeNull();
    expect(screen.queryByText(/生成购买意图/)).toBeNull();
    expect(screen.queryByText(/确认买入/)).toBeNull();
    expect(screen.queryByText(/SoLana/)).toBeNull();

    // gmgn.ai avatar must be rejected and non-native fallback must NEVER use ChainIcon
    expect(screen.queryByTestId('quickbuy-target-avatar-img')).toBeNull();
    expect(screen.getByTestId('quickbuy-target-avatar-fallback')).toBeTruthy();
    expect(screen.queryByTestId('quickbuy-target-avatar-native-chain-img')).toBeNull();
    expect(screen.queryByTestId('quickbuy-receive-avatar-native-chain-img')).toBeNull();

    await waitFor(() => expect(screen.getByTestId('quickbuy-balance-text')).toBeTruthy());

    // Selecting 0.1 BNB exceeds real balance ~0.002704 BNB -> disabled + explicit insufficient balance
    await fireEvent.press(screen.getByText('0.1'));
    expect(screen.getByTestId('quickbuy-insufficient-balance')).toBeTruthy();
    expect(screen.getByText(/余额不足/)).toBeTruthy();
    expect(screen.getByTestId('quickbuy-submit-btn').props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(submitSpy).not.toHaveBeenCalled();

    // Pressing MAX sets exact real ledger balance and clears insufficient balance
    await fireEvent.press(screen.getByTestId('quickbuy-max-btn'));
    expect(screen.queryByTestId('quickbuy-insufficient-balance')).toBeNull();
    expect(screen.getByTestId('quickbuy-submit-btn').props.accessibilityState).toMatchObject({
      disabled: false,
    });

    // Switching to USDT (0 real balance) disables MAX and flags insufficient balance for 0.001
    await fireEvent.press(screen.getByText('USDT'));
    await fireEvent.press(screen.getByText('0.001'));
    expect(screen.getByTestId('quickbuy-insufficient-balance')).toBeTruthy();
    expect(screen.getByTestId('quickbuy-submit-btn').props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  it('auto-enriches HTTPS token image when target has gmgn.ai image and uses official chain avatar only for native coins', async () => {
    jest.spyOn(marketApi, 'resolveToken').mockResolvedValue({
      ...CAKE_TOKEN,
      address: '0x2222222222222222222222222222222222222222',
      imageUrl: 'https://cdn.dexscreener.com/cms/images/enriched-token.png',
    });

    const enrichedScreen = await renderWithProviders(<QuickBuySheet />);
    await waitFor(() =>
      expect(enrichedScreen.getByTestId('quickbuy-target-avatar-img').props.source).toEqual({
        uri: 'https://cdn.dexscreener.com/cms/images/enriched-token.png',
      }),
    );
    expect(enrichedScreen.getByTestId('quickbuy-receive-avatar-img').props.source).toEqual({
      uri: 'https://cdn.dexscreener.com/cms/images/enriched-token.png',
    });

    // Native BNB uses official BSC icon when no HTTPS imageUrl is available
    useWalletUiStore.setState({
      activeChain: 'bsc',
      quickBuyTarget: {
        symbol: 'BNB',
        name: 'BNB',
        address: 'native',
        chain: 'bsc',
        priceUsd: '600',
        changePercent: 1.2,
        volumeUsd: null,
        imageUrl: null,
      },
    });
    const nativeScreen = await renderWithProviders(<QuickBuySheet />);
    expect(nativeScreen.getByTestId('quickbuy-target-avatar-native-chain-img').props.source).toBe(
      CHAIN_ICON_ASSETS.bsc,
    );
    expect(nativeScreen.getByTestId('quickbuy-receive-avatar-native-chain-img').props.source).toBe(
      CHAIN_ICON_ASSETS.bsc,
    );
  });

  it('resolves BSC token, highlights Pancake V2 quote, enforces confirmation phrase, and shows honest error without unsigned route copy', async () => {
    const resolveSpy = jest.spyOn(marketApi, 'resolveToken').mockImplementation(async (_chain, addr) => {
      if (addr === CAKE_ADDRESS) return CAKE_TOKEN;
      throw new AppApiError('Not found', { code: 'TOKEN_NOT_FOUND', status: 404 });
    });
    const quoteSpy = jest.spyOn(marketApi, 'quoteSwap').mockImplementation(async (req) => {
      if (req.tokenAddress === CAKE_ADDRESS) {
        return { ...CAKE_QUOTE, payAmount: req.amount };
      }
      throw new AppApiError('No direct V2 pair', { code: 'QUOTE_UNAVAILABLE', status: 409 });
    });
    const submitSpy = jest.spyOn(marketApi, 'submitSwap').mockRejectedValue(
      new AppApiError('Local signing disabled; PAID executor offline', {
        code: 'EXECUTION_CHANNEL_UNAVAILABLE',
        status: 409,
      }),
    );

    const screen = await renderWithProviders(<QuickBuySheet />);
    await waitFor(() => expect(screen.getByTestId('quickbuy-balance-text')).toBeTruthy());

    await fireEvent.press(screen.getByText('0.001'));
    await fireEvent.changeText(screen.getByTestId('quickbuy-token-address-input'), CAKE_ADDRESS);
    await fireEvent.press(screen.getByTestId('quickbuy-token-lookup-btn'));

    await waitFor(() => expect(screen.getByTestId('quickbuy-token-resolved')).toBeTruthy());
    expect(resolveSpy).toHaveBeenCalledWith('bsc', CAKE_ADDRESS);
    expect(screen.getByTestId('quickbuy-target-symbol').props.children).toBe('Cake');
    expect(screen.getByTestId('quickbuy-receive-avatar-img').props.source).toEqual({
      uri: 'https://cdn.dexscreener.com/cms/images/cake.png',
    });

    await waitFor(() => expect(screen.getByTestId('quickbuy-quote-out')).toBeTruthy());
    expect(screen.getByTestId('quickbuy-quote-out').props.children).toBe('0.352451');
    expect(screen.getByTestId('quickbuy-agg-pancake').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByTestId('quickbuy-agg-lifi').props.accessibilityState).toEqual({
      selected: false,
    });
    expect(screen.queryByText(/BSC_RPC_PANCAKE_V2_GETAMOUNTSOUT/)).toBeNull();
    expect(quoteSpy).toHaveBeenCalledWith({
      chain: 'bsc',
      tokenAddress: CAKE_ADDRESS,
      payAsset: 'BNB',
      amount: '0.001',
      slippage: '0.5',
    });

    // Old or mismatched phrase must be rejected before calling API
    await fireEvent.changeText(screen.getByTestId('quickbuy-confirm-input'), '确认买入 0.001 BNB');
    await fireEvent.press(screen.getByTestId('quickbuy-submit-btn'));
    expect(submitSpy).not.toHaveBeenCalled();

    // Exact phrase submits live /market/swap
    await fireEvent.changeText(screen.getByTestId('quickbuy-confirm-input'), '确认兑换 0.001 BNB');
    await fireEvent.press(screen.getByTestId('quickbuy-submit-btn'));

    await waitFor(() => expect(screen.getByTestId('quickbuy-swap-error')).toBeTruthy());
    expect(submitSpy).toHaveBeenCalledWith({
      chain: 'bsc',
      tokenAddress: CAKE_ADDRESS,
      payAsset: 'BNB',
      amount: '0.001',
      slippage: '0.5',
      confirmationText: '确认兑换 0.001 BNB',
      quoteFetchedAt: CAKE_QUOTE.fetchedAt,
    });
    expect(screen.getByTestId('quickbuy-swap-error-code').props.children).toBe(
      'EXECUTION_CHANNEL_UNAVAILABLE',
    );
    expect(screen.queryByTestId('quickbuy-unsigned-route-note')).toBeNull();
    expect(screen.queryByText(/Router /)).toBeNull();
    expect(useWalletUiStore.getState().quickBuyTarget).not.toBeNull();
    expect(screen.queryByTestId('quickbuy-swap-result')).toBeNull();
  });

  it('shows Jupiter V2 aggregator on Solana with live quote out/minOut/fee and honest SOLANA_WALLET_MISSING error', async () => {
    jest.spyOn(marketApi, 'quoteSwap').mockResolvedValue(JUPITER_USDC_QUOTE);
    const submitSpy = jest.spyOn(marketApi, 'submitSwap').mockRejectedValue(
      new AppApiError('Ledger has no Solana wallet', {
        code: 'SOLANA_WALLET_MISSING',
        status: 409,
      }),
    );
    useWalletUiStore.setState({
      activeChain: 'solana',
      selectedWalletScope: undefined,
      quickBuyTarget: {
        symbol: 'USDC',
        name: 'USD Coin',
        address: SOL_USDC_MINT,
        chain: 'solana',
        priceUsd: '1',
        changePercent: 0,
        volumeUsd: 1000000,
      },
    });

    const screen = await renderWithProviders(<QuickBuySheet />);
    expect(screen.getAllByText('SOL').length).toBeGreaterThan(0);
    expect(screen.queryByText('BNB')).toBeNull();
    expect(screen.getByTestId('quickbuy-agg-jupiter-label').props.children).toBe('Jupiter V2');
    expect(screen.queryByTestId('quickbuy-agg-lifi')).toBeNull();
    expect(screen.queryByTestId('quickbuy-agg-pancake')).toBeNull();

    await fireEvent.press(screen.getByText('0.01'));
    await waitFor(() => expect(screen.getByTestId('quickbuy-quote-out')).toBeTruthy());
    expect(screen.getByTestId('quickbuy-quote-out').props.children).toBe('0.733813');
    expect(screen.getByTestId('quickbuy-quote-minout').props.children).toBe('最小获得 0.730143');
    expect(screen.getByTestId('quickbuy-agg-jupiter').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.queryByText(/JUPITER_SWAP_V2_ORDER/)).toBeNull();
    expect(screen.getByTestId('quickbuy-fee-value').props.children).toBe('0.0001 SOL');

    await fireEvent.changeText(screen.getByTestId('quickbuy-confirm-input'), '确认兑换 0.01 SOL');
    await fireEvent.press(screen.getByTestId('quickbuy-submit-btn'));

    await waitFor(() => expect(screen.getByTestId('quickbuy-swap-error')).toBeTruthy());
    expect(submitSpy).toHaveBeenCalledWith({
      chain: 'solana',
      tokenAddress: SOL_USDC_MINT,
      payAsset: 'SOL',
      amount: '0.01',
      slippage: '0.5',
      confirmationText: '确认兑换 0.01 SOL',
      quoteFetchedAt: JUPITER_USDC_QUOTE.fetchedAt,
    });
    expect(screen.getByTestId('quickbuy-swap-error-code').props.children).toBe('SOLANA_WALLET_MISSING');
  });

  it('displays Li.Fi Fly / SushiSwap route honestly in compact aggregator bar and updates on inline slippage change', async () => {
    jest.spyOn(marketApi, 'quoteSwap').mockImplementation(async (req) => ({
      ...LIFI_FLY_CAKE_QUOTE,
      payAmount: req.amount,
      venue: req.slippage === '1.0' ? 'sushiswap' : 'fly',
    }));
    useWalletUiStore.setState({
      activeChain: 'bsc',
      selectedWalletScope: undefined,
      quickBuyTarget: {
        symbol: 'Cake',
        name: 'PancakeSwap Token',
        address: CAKE_ADDRESS,
        chain: 'bsc',
        priceUsd: null,
        changePercent: null,
        volumeUsd: null,
      },
    });

    const screen = await renderWithProviders(<QuickBuySheet />);
    await waitFor(() => expect(screen.getByTestId('quickbuy-balance-text')).toBeTruthy());

    await fireEvent.press(screen.getByText('0.001'));
    await waitFor(() => expect(screen.getByTestId('quickbuy-quote-out')).toBeTruthy());

    expect(screen.getByTestId('quickbuy-quote-out').props.children).toBe('0.352839');
    expect(screen.getByTestId('quickbuy-agg-lifi-label').props.children).toBe('Li.Fi · Fly');
    expect(screen.getByTestId('quickbuy-agg-lifi').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByTestId('quickbuy-agg-pancake').props.accessibilityState).toEqual({
      selected: false,
    });
    expect(screen.getByTestId('quickbuy-fee-value').props.children).toBe('—');
    expect(screen.queryByText(/LIFI_V1_QUOTE/)).toBeNull();

    // Switching inline slippage triggers a fresh quote without needing a hidden tune button
    await fireEvent.press(screen.getByTestId('quickbuy-slippage-1.0'));
    await waitFor(() =>
      expect(screen.getByTestId('quickbuy-agg-lifi-label').props.children).toBe(
        'Li.Fi · SushiSwap',
      ),
    );
  });

  it('renders verified txHash and orderId only when swap API returns MarketSwapResult', async () => {
    const mockResult: MarketSwapResult = {
      status: 'SUBMITTED',
      chain: 'bsc',
      walletScope: BSC_HOLDINGS.scope,
      txHash: '0xdeadbeef00000000000000000000000000000000000000000000000000001234',
      orderId: 'order-verified-42',
      quote: CAKE_QUOTE,
    };
    jest.spyOn(marketApi, 'quoteSwap').mockResolvedValue(CAKE_QUOTE);
    jest.spyOn(marketApi, 'submitSwap').mockResolvedValue(mockResult);

    const screen = await renderWithProviders(<QuickBuySheet />);
    await waitFor(() => expect(screen.getByTestId('quickbuy-balance-text')).toBeTruthy());
    await fireEvent.press(screen.getByText('0.001'));
    await waitFor(() => expect(screen.getByTestId('quickbuy-quote-out')).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId('quickbuy-confirm-input'), '确认兑换 0.001 BNB');
    await fireEvent.press(screen.getByTestId('quickbuy-submit-btn'));

    await waitFor(() => expect(screen.getByTestId('quickbuy-swap-result')).toBeTruthy());
    expect(screen.getByTestId('quickbuy-swap-txhash').props.children).toEqual([
      'txHash: ',
      mockResult.txHash,
    ]);
    expect(screen.getByTestId('quickbuy-swap-orderid').props.children).toEqual([
      'orderId: ',
      mockResult.orderId,
    ]);
  });

  it('shows honest error on invalid/cross-chain address and chain mismatch', async () => {
    jest.spyOn(marketApi, 'resolveToken').mockRejectedValue(
      new AppApiError('Invalid BSC address', { code: 'TOKEN_ADDRESS_INVALID', status: 400 }),
    );
    const screen = await renderWithProviders(<QuickBuySheet />);
    await fireEvent.changeText(screen.getByTestId('quickbuy-token-address-input'), '0x1234');
    await fireEvent.press(screen.getByTestId('quickbuy-token-lookup-btn'));

    await waitFor(() => expect(screen.getByTestId('quickbuy-token-error')).toBeTruthy());
    expect(screen.getByText(/TOKEN_ADDRESS_INVALID/)).toBeTruthy();
    expect(screen.getByTestId('quickbuy-quote-disabled')).toBeTruthy();
    expect(screen.getByTestId('quickbuy-submit-btn').props.accessibilityState).toMatchObject({
      disabled: true,
    });

    useWalletUiStore.setState({
      activeChain: 'bsc',
      selectedWalletScope: undefined,
      quickBuyTarget: {
        symbol: 'SOLMEME',
        name: 'Sol Meme',
        address: '11111111111111111111111111111111',
        chain: 'solana',
        priceUsd: null,
        changePercent: null,
        volumeUsd: null,
      },
    });
    const mismatchScreen = await renderWithProviders(<QuickBuySheet />);
    expect(mismatchScreen.getByTestId('quickbuy-chain-mismatch')).toBeTruthy();
    expect(mismatchScreen.getByTestId('quickbuy-submit-btn').props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(mismatchScreen.queryByText(/SoLana/)).toBeNull();
  });

  it('renders local USDT icon on receive/target strip with native BNB/SOL pay icons and prevents USDT->USDT on default pairs', async () => {
    const resolveSpy = jest.spyOn(marketApi, 'resolveToken');
    const quoteSpy = jest.spyOn(marketApi, 'quoteSwap').mockResolvedValue({
      ...CAKE_QUOTE,
      tokenAddress: OFFICIAL_BSC_USDT_ADDRESS,
      tokenSymbol: 'USDT',
      outAmount: '0.6',
      minOutAmount: '0.597',
    });

    useWalletUiStore.setState({
      activeChain: 'bsc',
      selectedWalletScope: undefined,
      quickBuyTarget: createOfficialUsdtTarget('bsc'),
    });

    const bscScreen = await renderWithProviders(<QuickBuySheet />);
    await waitFor(() => expect(bscScreen.getByTestId('quickbuy-balance-text')).toBeTruthy());

    // Pay side keeps official BNB icon and omits USDT pay pill so USDT -> USDT cannot happen
    expect(bscScreen.getByTestId('quickbuy-pay-icon-bnb-img').props.source).toBe(
      CHAIN_ICON_ASSETS.bsc,
    );
    expect(within(bscScreen.getByTestId('quickbuy-pay-card')).queryByText('USDT')).toBeNull();
    // Receive card and target strip display local Tether icon without calling resolveToken
    expect(bscScreen.getByTestId('quickbuy-target-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );
    expect(bscScreen.getByTestId('quickbuy-receive-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );
    expect(bscScreen.queryByTestId('quickbuy-receive-avatar-fallback')).toBeNull();
    expect(resolveSpy).not.toHaveBeenCalled();

    await fireEvent.press(bscScreen.getByText('0.001'));
    await waitFor(() => expect(bscScreen.getByTestId('quickbuy-quote-out')).toBeTruthy());
    expect(quoteSpy).toHaveBeenCalledWith({
      chain: 'bsc',
      tokenAddress: OFFICIAL_BSC_USDT_ADDRESS,
      payAsset: 'BNB',
      amount: '0.001',
      slippage: '0.5',
    });
    expect(bscScreen.getByTestId('quickbuy-confirm-input').props.placeholder).toContain(
      '确认兑换 0.001 BNB',
    );

    // Solana default pair: SOL -> Solana official USDT
    useWalletUiStore.setState({
      activeChain: 'solana',
      selectedWalletScope: undefined,
      quickBuyTarget: createOfficialUsdtTarget('solana'),
    });

    const solScreen = await renderWithProviders(<QuickBuySheet />);
    expect(solScreen.getByTestId('quickbuy-pay-icon-sol-img').props.source).toBe(
      CHAIN_ICON_ASSETS.solana,
    );
    expect(solScreen.getByTestId('quickbuy-target-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );
    expect(solScreen.getByTestId('quickbuy-receive-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );
    expect(solScreen.getByText('确认兑换 (0 SOL)')).toBeTruthy();
    expect(solScreen.getByTestId('quickbuy-confirm-input').props.placeholder).toContain(
      '确认兑换 0 SOL',
    );
    expect(useWalletUiStore.getState().quickBuyTarget?.address).toBe(OFFICIAL_SOLANA_USDT_MINT);
  });

  it('does not request /wallet/holdings or show a 409 error panel when wallet/status is not CONNECTED', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockRejectedValue(
      new AppApiError('Wallet not connected', { code: 'WALLET_NOT_CONNECTED', status: 409 }),
    );

    const screen = await renderWithProviders(<QuickBuySheet />);
    await waitFor(() => expect(screen.getByTestId('quickbuy-sheet-title')).toBeTruthy());

    expect(holdingsSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId('quickbuy-balance-text')).toBeNull();
    expect(screen.queryByText(/WALLET_NOT_CONNECTED/)).toBeNull();
    expect(screen.queryByText(/Wallet not connected/)).toBeNull();

    await fireEvent.press(screen.getByText('0.001'));
    expect(screen.queryByTestId('quickbuy-insufficient-balance')).toBeNull();
    expect(screen.getByTestId('quickbuy-submit-btn').props.accessibilityState).toMatchObject({
      disabled: false,
    });
  });

  it('blocks mismatched or LEDGER holdings responses from displaying stale balances', async () => {
    const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      ...BSC_HOLDINGS,
      source: 'GROK_BOT_LEDGER',
    });

    const screen = await renderWithProviders(<QuickBuySheet />);
    await waitFor(() => expect(holdingsSpy).toHaveBeenCalledWith('bsc'));

    expect(screen.queryByTestId('quickbuy-balance-text')).toBeNull();
    await fireEvent.press(screen.getByText('0.1'));
    expect(screen.queryByTestId('quickbuy-insufficient-balance')).toBeNull();
  });

  it('treats missing BSC USDT under NATIVE_ONLY holdings as unknown instead of 0 balance and keeps exact confirmation phrase', async () => {
    const holdingsSpy = jest.spyOn(walletApi, 'holdings').mockResolvedValue({
      ...BSC_HOLDINGS,
      coverage: 'NATIVE_ONLY',
    });
    const submitSpy = jest.spyOn(marketApi, 'submitSwap').mockRejectedValue(
      new AppApiError('Execution disabled', {
        code: 'EXECUTION_CHANNEL_UNAVAILABLE',
        status: 409,
      }),
    );

    const screen = await renderWithProviders(<QuickBuySheet />);
    await waitFor(() => expect(holdingsSpy).toHaveBeenCalledWith('bsc'));
    await waitFor(() => expect(screen.getByTestId('quickbuy-balance-text')).toBeTruthy());

    await fireEvent.press(screen.getByText('USDT'));
    await fireEvent.press(screen.getByText('0.001'));

    expect(screen.queryByTestId('quickbuy-balance-text')).toBeNull();
    expect(screen.queryByTestId('quickbuy-insufficient-balance')).toBeNull();
    expect(screen.queryByText(/余额不足/)).toBeNull();
    expect(screen.getByTestId('quickbuy-submit-btn').props.accessibilityState).toMatchObject({
      disabled: false,
    });

    // Confirmation phrase must match exact string without trimming
    await fireEvent.changeText(screen.getByTestId('quickbuy-confirm-input'), ' 确认兑换 0.001 USDT ');
    await fireEvent.press(screen.getByTestId('quickbuy-submit-btn'));
    expect(submitSpy).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('quickbuy-confirm-input'), '确认兑换 0.001 USDT');
    await fireEvent.press(screen.getByTestId('quickbuy-submit-btn'));
    await waitFor(() => expect(submitSpy).toHaveBeenCalledTimes(1));
    expect(submitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        chain: 'bsc',
        payAsset: 'USDT',
        amount: '0.001',
        confirmationText: '确认兑换 0.001 USDT',
      }),
    );
  });
});
