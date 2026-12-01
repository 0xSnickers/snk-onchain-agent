import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import type { ActiveWatchChain, WatchActivityList, WatchedWalletEvent } from '@snk/contracts';
import { OFFICIAL_SOLANA_USDT_MINT, USDT_ICON_ASSET } from '@/components/ui/UsdtIcon';
import { AppApiError } from '@/core/http/apiError';
import { useWalletUiStore } from '@/features/wallet';
import { renderWithProviders } from '@/test/render';
import * as platform from '@/utils/platform';
import { watchApi } from '../api/watchApi';
import {
  getTodayShanghaiDate,
  sanitizeActivityImageUrl,
  shiftShanghaiDate,
} from '../utils/watchActivity';
import { WatchConsoleView } from './WatchConsoleView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) },
  useLocalSearchParams: jest.fn(() => ({})),
  useNavigation: jest.fn(() => ({
    getState: jest.fn(() => ({ index: 0, routes: [{ name: 'watch' }] })),
  })),
}));

const SOL_WALLET = {
  id: '4b1ba225-2807-4410-a571-0aa33f253d18',
  chain: 'solana' as const,
  address: '8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6',
  addressNormalized: '8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6',
  label: 'Cooker.hl | 版本之子',
  note: null,
  createdAt: '2026-11-27T01:00:00Z',
  updatedAt: '2026-11-27T01:00:00Z',
};

const SOL_WALLET_SECOND = {
  id: '9e2cc110-1234-4410-a571-0aa33f253d99',
  chain: 'solana' as const,
  address: '2fg5QD1eD7rzNNCsvnhmXFm5hqNgwTTG8p7kQ6f3rx6f',
  addressNormalized: '2fg5QD1eD7rzNNCsvnhmXFm5hqNgwTTG8p7kQ6f3rx6f',
  label: 'Cupsey',
  note: null,
  createdAt: '2026-11-27T02:00:00Z',
  updatedAt: '2026-11-27T02:00:00Z',
};

function makeEvent(overrides: Partial<WatchedWalletEvent> = {}): WatchedWalletEvent {
  return {
    id: 'evt-1',
    walletId: SOL_WALLET.id,
    wallet: { id: SOL_WALLET.id, address: SOL_WALLET.address, label: SOL_WALLET.label },
    chain: 'solana',
    txHash: '4hwg72HKdVxC2ATs26xL8Cck9z73XhwoaV2qXtNdenJwRMnfFxPjW4oJcnLCrak4',
    logIndex: 'token:TTWofwAge91oFhZs7kpQdyrVRkmevgM88xijGvQFbKo',
    blockTime: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
    direction: 'TRANSFER',
    tokenAddress: 'TTWofwAge91oFhZs7kpQdyrVRkmevgM88xijGvQFbKo',
    tokenSymbol: null,
    tokenName: null,
    imageUrl: null,
    amountRaw: '81',
    amountUi: '0.000081',
    valueUsd: null,
    tradeId: null,
    tradeAmountUi: null,
    quoteTokenAddress: null,
    quoteTokenSymbol: null,
    quoteAmountUi: null,
    priceQuote: null,
    metadataSource: null,
    metadataFetchedAt: null,
    metadataErrorCode: null,
    counterparty: null,
    source: 'SOLANA_RPC_TOKEN_BALANCE_DELTA',
    fetchedAt: new Date(Date.now() - 30 * 1000).toISOString(),
    explorerUrl:
      'https://solscan.io/tx/4hwg72HKdVxC2ATs26xL8Cck9z73XhwoaV2qXtNdenJwRMnfFxPjW4oJcnLCrak4',
    ...overrides,
  };
}

function makeActivityPage(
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
    state: 'READY',
    source: 'CHAIN_RPC',
    fetchedAt: new Date(Date.now() - 30 * 1000).toISOString(),
    collection: [],
    coverage:
      chain === 'solana'
        ? 'SOLANA_LATEST_10_THEN_INCREMENTAL'
        : 'BSC_RECENT_100_BLOCKS_THEN_INCREMENTAL_ERC20',
    ...overrides,
  };
}

const ACTIVITY_WAIT_OPTIONS = { timeout: 3000 };

describe('WatchConsoleView P1 on-chain activity table', () => {
  beforeAll(() => {
    // Eagerly resolve React Native's lazy getter exports before the first test's waitFor clock starts,
    // so cold Jest module loading of ScrollView/TextInput/Image does not exhaust the default 1000ms budget
    // between listWallets and listWalletActivity on busy CI runners.
    void [ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View];
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    useWalletUiStore.setState({ activeChain: 'solana', toastMessage: null });
  });

  it('renders GMGN 9-column headers, maps Buy/Sell/Tx In/Tx Out, keeps Price/Profit/Gas empty, and rejects gmgn.ai avatars', async () => {
    expect(sanitizeActivityImageUrl('https://gmgn.ai/external-res/logo.png')).toBeNull();
    expect(sanitizeActivityImageUrl('https://cdn.gmgn.ai/logo.png')).toBeNull();
    expect(sanitizeActivityImageUrl('https://cdn.example.com/ok.png')).toBe(
      'https://cdn.example.com/ok.png',
    );

    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'solana',
      items: [SOL_WALLET],
      limit: 100,
    });
    const evtBuy = makeEvent({
      id: 'evt-buy',
      direction: 'BUY',
      tokenAddress: 'JoeyMint11111111111111111111111111111111111',
      tokenSymbol: 'Joey',
      imageUrl: 'https://cdn.example.com/joey.png',
      amountUi: '22100000',
      valueUsd: '380.6',
      blockTime: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
    });
    const evtSell = makeEvent({
      id: 'evt-sell',
      direction: 'SELL',
      tokenAddress: 'GmgnBlocked11111111111111111111111111111111',
      tokenSymbol: 'SOLCAP',
      imageUrl: 'https://gmgn.ai/external-res/solcap.webp',
      amountUi: '-56730',
      valueUsd: null,
      blockTime: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    });
    const evtTxIn = makeEvent({
      id: 'evt-in',
      direction: 'TRANSFER',
      amountUi: '0.000081',
      counterparty: 'DD2K9999999999999999999999999999999999Zo19',
      imageUrl: null,
    });
    const evtTxOut = makeEvent({
      id: 'evt-out',
      direction: 'TRANSFER',
      tokenAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      tokenSymbol: 'USDC',
      imageUrl: 'https://cdn.example.com/usdc.png',
      amountUi: '-12.5',
      amountRaw: '-12500000',
      counterparty: 'ByaB1111111111111111111111111111111111dsyY',
    });
    const evtNeutral = makeEvent({
      id: 'evt-neutral',
      direction: 'TRANSFER',
      amountUi: '0',
      amountRaw: '0',
    });

    jest.spyOn(watchApi, 'listWalletActivity').mockResolvedValue(
      makeActivityPage('solana', {
        walletId: SOL_WALLET.id,
        items: [evtBuy, evtSell, evtTxIn, evtTxOut, evtNeutral],
        nextCursor: null,
      }),
    );

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(
      () => expect(screen.getByTestId('watch-activity-list')).toBeTruthy(),
      ACTIVITY_WAIT_OPTIONS,
    );

    // Mobile compact header: no Profit, Gas, MC, or Liq columns, and no horizontal scroll needed
    const header = screen.getByTestId('watch-activity-table-header');
    expect(within(header).getByText(/Type · Token/)).toBeTruthy();
    expect(within(header).getByText(/Total USD \/ Age/)).toBeTruthy();
    expect(within(header).getByText('Action')).toBeTruthy();
    expect(within(header).queryByText('Profit')).toBeNull();
    expect(within(header).queryByText('Gas')).toBeNull();
    expect(within(header).queryByText('MC')).toBeNull();
    expect(within(header).queryByText('Total SOL')).toBeNull();
    expect(screen.queryByText('Liq')).toBeNull();
    expect(screen.queryByTestId('watch-activity-table-scroll')).toBeNull();

    // Type badges
    expect(within(screen.getByTestId('watch-activity-type-evt-buy')).getByText('Buy')).toBeTruthy();
    expect(within(screen.getByTestId('watch-activity-type-evt-sell')).getByText('Sell')).toBeTruthy();
    expect(within(screen.getByTestId('watch-activity-type-evt-in')).getByText('Tx In')).toBeTruthy();
    expect(within(screen.getByTestId('watch-activity-type-evt-out')).getByText('Tx Out')).toBeTruthy();
    expect(
      within(screen.getByTestId('watch-activity-type-evt-neutral')).getByText('转账'),
    ).toBeTruthy();

    // Amount & counterparty formatting
    expect(
      within(screen.getByTestId('watch-activity-amount-evt-buy')).getByText('22.1M'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('watch-activity-amount-evt-sell')).getByText('56.73K'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('watch-activity-amount-evt-in')).getByText('+0.000081'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('watch-activity-amount-evt-in')).getByText('From DD2K99...Zo19'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('watch-activity-amount-evt-out')).getByText('-12.5'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('watch-activity-amount-evt-out')).getByText('To ByaB11...dsyY'),
    ).toBeTruthy();

    // Total USD shown only when valueUsd exists; Profit / Gas removed
    expect(
      within(screen.getByTestId('watch-activity-total-evt-buy')).getByText('$380.6'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('watch-activity-total-evt-sell')).getByText('—'),
    ).toBeTruthy();
    expect(screen.queryByTestId('watch-activity-profit-evt-buy')).toBeNull();
    expect(screen.queryByTestId('watch-activity-gas-evt-buy')).toBeNull();
    expect(screen.queryByTestId('watch-activity-copy-tx-evt-buy')).toBeNull();
    expect(screen.queryByTestId('watch-activity-filter-token-evt-buy')).toBeNull();
    expect(screen.getByTestId('watch-activity-tx-evt-buy')).toBeTruthy();

    // Localized Chinese relative Age
    expect(screen.getByTestId('watch-activity-age-evt-buy').props.children).toBe('6小时前');
    expect(screen.getByTestId('watch-activity-age-evt-in').props.children).toBe('12分钟前');

    // TokenAvatar: valid https loads, missing & gmgn.ai fall back
    expect(screen.getByTestId('watch-activity-avatar-evt-buy-img').props.source).toEqual({
      uri: 'https://cdn.example.com/joey.png',
    });
    expect(screen.getByTestId('watch-activity-avatar-evt-sell-fallback')).toBeTruthy();
    expect(screen.queryByTestId('watch-activity-avatar-evt-sell-img')).toBeNull();
    expect(screen.getByTestId('watch-activity-avatar-evt-in-fallback')).toBeTruthy();
  });

  it('supports single Action explorer link, copy token address, and load more pagination', async () => {
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'solana',
      items: [SOL_WALLET],
      limit: 100,
    });
    const evtIn = makeEvent({
      id: 'evt-in',
      tokenAddress: 'TTWofwAge91oFhZs7kpQdyrVRkmevgM88xijGvQFbKo',
      amountUi: '0.000081',
    });
    const evtOut = makeEvent({
      id: 'evt-out',
      tokenAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      tokenSymbol: 'USDC',
      amountUi: '-12.5',
      amountRaw: '-12500000',
    });
    const evtPage2 = makeEvent({
      id: 'evt-raw',
      tokenAddress: 'TTWofwAge91oFhZs7kpQdyrVRkmevgM88xijGvQFbKo',
      amountUi: null,
      amountRaw: '500',
    });

    const listActivitySpy = jest
      .spyOn(watchApi, 'listWalletActivity')
      .mockResolvedValueOnce(
        makeActivityPage('solana', {
          walletId: SOL_WALLET.id,
          items: [evtIn, evtOut],
          nextCursor: 'cursor-page-2',
        }),
      )
      .mockResolvedValueOnce(
        makeActivityPage('solana', {
          walletId: SOL_WALLET.id,
          items: [evtPage2],
          nextCursor: null,
        }),
      );
    const openUrlSpy = jest.spyOn(platform, 'openExternalUrl').mockResolvedValue(true);
    const copySpy = jest.spyOn(platform, 'copyText').mockResolvedValue(true);

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(
      () => expect(screen.getByTestId('watch-activity-list')).toBeTruthy(),
      ACTIVITY_WAIT_OPTIONS,
    );
    expect(screen.getByTestId('watch-stat-feed-value').props.children).toBe('2+ 条');

    // Action keeps only the rightmost explorer link button
    await fireEvent.press(screen.getByTestId('watch-activity-tx-evt-in'));
    expect(openUrlSpy).toHaveBeenCalledWith(evtIn.explorerUrl);
    expect(screen.queryByTestId('watch-activity-copy-tx-evt-in')).toBeNull();
    expect(screen.queryByTestId('watch-activity-filter-token-evt-out')).toBeNull();

    // Copy token address still works cleanly
    await fireEvent.press(screen.getByTestId('watch-activity-copy-token-evt-out'));
    expect(copySpy).toHaveBeenCalledWith(evtOut.tokenAddress);
    expect(useWalletUiStore.getState().toastMessage).toBe('已复制代币地址');

    // Load more raw-unit item
    await fireEvent.press(screen.getByTestId('watch-activity-load-more-btn'));
    await waitFor(() => expect(screen.getByText('+500')).toBeTruthy());
    expect(screen.getByText('原始单位')).toBeTruthy();
    expect(listActivitySpy).toHaveBeenLastCalledWith(
      SOL_WALLET.id,
      'TRADE',
      'cursor-page-2',
      getTodayShanghaiDate(),
    );
  });

  it('defaults to today + TRADE and switches TRADE / BUY / SELL / ALL filters and dates for selected KOL', async () => {
    const today = getTodayShanghaiDate();
    const yesterday = shiftShanghaiDate(today, -1);
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'solana',
      items: [SOL_WALLET],
      limit: 100,
    });
    const listActivitySpy = jest.spyOn(watchApi, 'listWalletActivity').mockImplementation(
      async (walletId, direction, _cursor, date) => {
        if (direction === 'TRADE' || direction === 'ALL') {
          return makeActivityPage('solana', {
            walletId,
            direction,
            date: date ?? null,
            coverage: 'SOLANA_DAY_ADDRESS_SIGNATURES',
            state: 'READY',
            items: [makeEvent({ direction: direction === 'TRADE' ? 'BUY' : 'TRANSFER' })],
          });
        }
        return makeActivityPage('solana', {
          walletId,
          direction,
          date: date ?? null,
          coverage: 'SOLANA_DAY_ADDRESS_SIGNATURES',
          state: 'EMPTY',
          items: [],
        });
      },
    );

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(
      () => expect(screen.getByTestId('watch-activity-list')).toBeTruthy(),
      ACTIVITY_WAIT_OPTIONS,
    );
    expect(listActivitySpy).toHaveBeenCalledWith(SOL_WALLET.id, 'TRADE', undefined, today);

    await fireEvent.press(screen.getByTestId('watch-activity-date-prev'));
    await waitFor(() =>
      expect(listActivitySpy).toHaveBeenCalledWith(SOL_WALLET.id, 'TRADE', undefined, yesterday),
    );
    expect(screen.getByTestId('watch-activity-date-input').props.value).toBe(yesterday);

    const twoDaysAgo = shiftShanghaiDate(today, -2);
    await fireEvent.changeText(screen.getByTestId('watch-activity-date-input'), twoDaysAgo);
    await waitFor(() =>
      expect(listActivitySpy).toHaveBeenCalledWith(SOL_WALLET.id, 'TRADE', undefined, twoDaysAgo),
    );

    await fireEvent.press(screen.getByTestId('watch-activity-date-today'));
    await waitFor(() =>
      expect(screen.getByTestId('watch-activity-date-input').props.value).toBe(today),
    );

    await fireEvent.changeText(screen.getByTestId('watch-activity-date-input'), '2026-02-30');
    expect(screen.getByTestId('watch-activity-date-error')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('watch-activity-filter-BUY'));
    await waitFor(() => expect(screen.getByTestId('watch-activity-empty')).toBeTruthy());
    expect(listActivitySpy).toHaveBeenCalledWith(SOL_WALLET.id, 'BUY', undefined, today);
    expect(screen.getByText('当前筛选暂无已验证买卖记录')).toBeTruthy();
    expect(screen.getByText(/本版不将普通转入\/转出推断为买卖/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('watch-activity-filter-SELL'));
    await waitFor(() =>
      expect(listActivitySpy).toHaveBeenCalledWith(SOL_WALLET.id, 'SELL', undefined, today),
    );
    await waitFor(() => expect(screen.getByTestId('watch-activity-empty')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('watch-activity-filter-ALL'));
    await waitFor(() =>
      expect(listActivitySpy).toHaveBeenCalledWith(SOL_WALLET.id, 'ALL', undefined, today),
    );
  });

  it('switches Activity feed and spotlight card when user selects another KOL address', async () => {
    const today = getTodayShanghaiDate();
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'solana',
      items: [SOL_WALLET, SOL_WALLET_SECOND],
      limit: 100,
    });
    const listWalletActivitySpy = jest.spyOn(watchApi, 'listWalletActivity').mockImplementation(
      async (walletId) =>
        makeActivityPage('solana', {
          walletId,
          direction: 'TRADE',
          state: 'READY',
          items: [
            makeEvent({
              id: `evt-${walletId}`,
              walletId,
              direction: 'BUY',
              tokenSymbol: walletId === SOL_WALLET.id ? 'SOLCAP' : 'BONK',
              amountUi: '1000',
              valueUsd: '120',
            }),
          ],
        }),
    );

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(() => expect(screen.getByText('SOLCAP')).toBeTruthy(), ACTIVITY_WAIT_OPTIONS);
    expect(listWalletActivitySpy).toHaveBeenCalledWith(SOL_WALLET.id, 'TRADE', undefined, today);
    expect(
      within(screen.getByTestId('watch-activity-kol-scope')).getByText(SOL_WALLET.label),
    ).toBeTruthy();
    expect(screen.getByTestId(`watch-wallet-card-${SOL_WALLET.id}`)).toBeTruthy();

    await fireEvent.press(screen.getByTestId(`watch-kol-tab-${SOL_WALLET_SECOND.id}`));
    await waitFor(() => expect(screen.getByText('BONK')).toBeTruthy());
    expect(listWalletActivitySpy).toHaveBeenCalledWith(
      SOL_WALLET_SECOND.id,
      'TRADE',
      undefined,
      today,
    );
    expect(
      within(screen.getByTestId('watch-activity-kol-scope')).getByText(SOL_WALLET_SECOND.label),
    ).toBeTruthy();
    expect(screen.getByTestId(`watch-wallet-card-${SOL_WALLET_SECOND.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`watch-wallet-card-${SOL_WALLET.id}`)).toBeNull();

    // Left/right scroll arrows and section-header Add button are present
    expect(screen.getByTestId('watch-kol-scroll-left')).toBeTruthy();
    expect(screen.getByTestId('watch-kol-scroll-right')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('watch-kol-rail-add-btn'));
    expect(screen.getByTestId('watch-add-form')).toBeTruthy();
  });

  it('hides giant COLLECTING loading card when cached items already exist, and shows it only when list is empty', async () => {
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'solana',
      items: [SOL_WALLET],
      limit: 100,
    });
    const listSpy = jest
      .spyOn(watchApi, 'listWalletActivity')
      .mockResolvedValueOnce(
        makeActivityPage('solana', {
          walletId: SOL_WALLET.id,
          state: 'COLLECTING',
          items: [makeEvent({ id: 'evt-partial' })],
        }),
      )
      .mockResolvedValueOnce(
        makeActivityPage('solana', {
          walletId: SOL_WALLET.id,
          state: 'COLLECTING',
          items: [],
        }),
      );

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(
      () => expect(screen.getByTestId('watch-activity-list')).toBeTruthy(),
      ACTIVITY_WAIT_OPTIONS,
    );
    expect(screen.queryByTestId('watch-activity-collecting')).toBeNull();
    expect(screen.queryByTestId('watch-activity-empty')).toBeNull();
    expect(screen.getByTestId('watch-stat-feed-value').props.children).toBe('采集中');

    await fireEvent.press(screen.getByTestId('watch-activity-refresh-btn'));
    await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId('watch-activity-collecting')).toBeTruthy());
    expect(screen.queryByTestId('watch-activity-list')).toBeNull();
    expect(screen.getByText('正在采集链上动态')).toBeTruthy();
  });

  it('surfaces 409 WATCH_RPC_UNSET and 502 upstream RPC errors explicitly without empty success', async () => {
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'solana',
      items: [SOL_WALLET],
      limit: 100,
    });
    const listActivitySpy = jest
      .spyOn(watchApi, 'listWalletActivity')
      .mockRejectedValueOnce(new AppApiError('RPC UNSET', { code: 'WATCH_RPC_UNSET', status: 409 }))
      .mockRejectedValueOnce(
        new AppApiError('RPC rate limited', { code: 'WATCH_RPC_RATE_LIMITED', status: 502 }),
      );

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(
      () => expect(screen.getByTestId('watch-activity-error')).toBeTruthy(),
      ACTIVITY_WAIT_OPTIONS,
    );

    expect(screen.getByText('WATCH_RPC_UNSET')).toBeTruthy();
    expect(screen.getByText(/RPC UNSET：/)).toBeTruthy();
    expect(screen.getByTestId('watch-stat-feed-value').props.children).toBe('RPC UNSET');
    expect(screen.queryByTestId('watch-activity-empty')).toBeNull();

    await fireEvent.press(screen.getByTestId('watch-activity-retry-btn'));
    await waitFor(() => expect(screen.getByText('WATCH_RPC_RATE_LIMITED')).toBeTruthy());
    expect(screen.getByText(/链上 RPC 触发限流/)).toBeTruthy();
    expect(listActivitySpy).toHaveBeenCalledTimes(2);
  });

  it('keeps cached trade rows visible alongside a warning banner when warningCode is WATCH_RPC_RATE_LIMITED', async () => {
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'solana',
      items: [SOL_WALLET],
      limit: 100,
    });
    const cachedSwap = makeEvent({
      id: 'ev-cached-429',
      direction: 'BUY',
      tokenSymbol: 'SOLCAP',
      tradeId: 'pump:1',
      tradeAmountUi: '1000',
      quoteTokenAddress: 'native',
      quoteTokenSymbol: 'SOL',
      quoteAmountUi: '1.5',
      priceQuote: '0.0015',
      valueUsd: '120',
      source: 'SOLANA_RPC_PUMPFUN_BONDING_SWAP',
    });
    jest.spyOn(watchApi, 'listWalletActivity').mockResolvedValue(
      makeActivityPage('solana', {
        walletId: SOL_WALLET.id,
        state: 'READY',
        warningCode: 'WATCH_RPC_RATE_LIMITED',
        items: [cachedSwap],
      }),
    );

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(
      () => expect(screen.getByTestId('watch-activity-warning')).toBeTruthy(),
      ACTIVITY_WAIT_OPTIONS,
    );
    expect(screen.getByTestId('watch-activity-row-ev-cached-429')).toBeTruthy();
    expect(screen.getByText('SOLCAP')).toBeTruthy();
  });

  it('follows chain switch between SOL and BSC and supports manual refresh', async () => {
    jest.spyOn(watchApi, 'listWallets').mockImplementation(async (chain) => ({
      chain,
      items: chain === 'solana' ? [SOL_WALLET] : [],
      limit: 100,
    }));
    const listWalletActivitySpy = jest.spyOn(watchApi, 'listWalletActivity').mockImplementation(
      async (walletId) =>
        makeActivityPage('solana', {
          walletId,
          state: 'READY',
          items: [makeEvent()],
        }),
    );
    const listActivitySpy = jest.spyOn(watchApi, 'listActivity').mockImplementation(
      async (chain) =>
        makeActivityPage(chain, {
          state: 'EMPTY',
          items: [],
        }),
    );

    const today = getTodayShanghaiDate();
    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(
      () => expect(screen.getByTestId('watch-activity-list')).toBeTruthy(),
      ACTIVITY_WAIT_OPTIONS,
    );
    expect(listWalletActivitySpy).toHaveBeenCalledWith(SOL_WALLET.id, 'TRADE', undefined, today);

    await act(async () => {
      useWalletUiStore.getState().setActiveChain('bsc');
    });

    await waitFor(() => expect(screen.getByTestId('watch-activity-empty')).toBeTruthy());
    expect(listActivitySpy).toHaveBeenCalledWith('bsc', 'TRADE', undefined, today);
    expect(screen.getByText(/不代表该钱包未发生交易/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('watch-activity-refresh-btn'));
    await waitFor(() =>
      expect(
        listActivitySpy.mock.calls.filter(([chain]) => chain === 'bsc').length,
      ).toBeGreaterThanOrEqual(2),
    );
  });

  it('renders trade USD unit Price, Total USD + quote SOL, and quote-only fallback when USD is missing', async () => {
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'solana',
      items: [SOL_WALLET],
      limit: 100,
    });
    const buyWithUsd = makeEvent({
      id: 'evt-solcap',
      direction: 'BUY',
      tokenAddress: 'J2We8huLbXG4Ueij766B6Yzjg3Ktf2qH5zhaD3cDpump',
      tokenSymbol: 'SOLCAP',
      amountUi: '13486139.487086',
      tradeId: 'pump:1:12',
      tradeAmountUi: '13486139.487086',
      quoteTokenAddress: 'native',
      quoteTokenSymbol: 'SOL',
      quoteAmountUi: '4.950000000',
      priceQuote: '0.000000367043',
      valueUsd: '356.19',
    });
    const sellQuoteOnly = makeEvent({
      id: 'evt-quote-only',
      direction: 'SELL',
      tokenAddress: 'FeccRb3511111111111111111111111111111111111',
      tokenSymbol: 'Joey',
      amountUi: '-1000',
      tradeId: 'pump:1:4',
      tradeAmountUi: '1000',
      quoteTokenAddress: 'native',
      quoteTokenSymbol: 'SOL',
      quoteAmountUi: '5.26',
      priceQuote: '0.00526',
      valueUsd: null,
    });
    jest.spyOn(watchApi, 'listWalletActivity').mockResolvedValue(
      makeActivityPage('solana', {
        walletId: SOL_WALLET.id,
        direction: 'TRADE',
        items: [buyWithUsd, sellQuoteOnly],
        nextCursor: null,
      }),
    );

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(
      () => expect(screen.getByTestId('watch-activity-list')).toBeTruthy(),
      ACTIVITY_WAIT_OPTIONS,
    );

    expect(
      within(screen.getByTestId('watch-activity-row-evt-solcap')).getByText('$356.19'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('watch-activity-row-evt-solcap')).getByText('4.95 SOL'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('watch-activity-price-evt-solcap')).queryByText('—'),
    ).toBeNull();

    expect(
      within(screen.getByTestId('watch-activity-row-evt-quote-only')).getByText('5.26 SOL'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('watch-activity-price-evt-quote-only')).getByText('0.00526 SOL'),
    ).toBeTruthy();
  });

  it('passes tokenAddress and chain to WatchActivityEventRow TokenAvatar for official Solana USDT', async () => {
    jest.spyOn(watchApi, 'listWallets').mockResolvedValue({
      chain: 'solana',
      items: [SOL_WALLET],
      limit: 100,
    });
    const usdtEvt = makeEvent({
      id: 'evt-usdt',
      direction: 'BUY',
      tokenAddress: OFFICIAL_SOLANA_USDT_MINT,
      tokenSymbol: 'USDT',
      imageUrl: null,
      amountUi: '50',
      valueUsd: '50',
    });
    jest.spyOn(watchApi, 'listWalletActivity').mockResolvedValue(
      makeActivityPage('solana', {
        walletId: SOL_WALLET.id,
        direction: 'TRADE',
        items: [usdtEvt],
      }),
    );

    const screen = await renderWithProviders(<WatchConsoleView />);
    await waitFor(
      () =>
        expect(
          screen.getByTestId('watch-activity-avatar-evt-usdt-official-usdt-img').props.source,
        ).toBe(USDT_ICON_ASSET),
      ACTIVITY_WAIT_OPTIONS,
    );
    expect(screen.queryByTestId('watch-activity-avatar-evt-usdt-fallback')).toBeNull();
  });
});
