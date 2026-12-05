import { fireEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { renderWithProviders } from '@/test/render';
import { scannerApi } from '../api/scannerApi';
import { ScannerBoardView } from './ScannerBoardView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
}));

const MOCK_BOARD = {
  chain: 'bsc' as const,
  marketRegime: 'NORMAL' as const,
  lastScanAt: '2026-12-02T12:00:00Z',
  lastScanDurationMs: 2400,
  autoScanEnabled: false,
  scanIntervalSec: 180,
  snapshotRetentionDays: 7,
  unreadAlertCount: 1,
  recentAlerts: [
    {
      id: 'alert-1',
      chain: 'bsc' as const,
      signalId: 'sig-1',
      tokenAddress: '0x1111111111111111111111111111111111111111',
      symbol: 'ALPHA',
      kind: 'PLATINUM_HIT' as const,
      fromState: 'ACTIVE_SILVER' as const,
      toState: 'ACTIVE_PLATINUM' as const,
      tier: 'PLATINUM' as const,
      priceUsd: 0.025,
      maxPositionUsd: 500,
      reason: '2 维动能加速（capital/chips）',
      createdAt: '2026-12-02T11:59:00Z',
      readAt: null,
    },
  ],
  summary: {
    totalTracked: 1,
    activeCount: 1,
    platinumCount: 1,
    silverCount: 0,
    coolingCount: 0,
    invalidatedCount: 0,
    blockedCount: 0,
    warmingUpCount: 0,
  },
  shadowStats: {
    evaluatedCount: 1,
    avgMfePercent: 24.5,
    avgMaePercent: -4.2,
    platinumAvgMfePercent: 24.5,
    silverAvgMfePercent: null,
  },
  sources: [
    { source: 'GMGN_TRENDING', ok: true, count: 20, errorCode: null, message: null },
    {
      source: 'AGENT_LAUNCHPADS',
      ok: false,
      count: 0,
      errorCode: 'LAUNCH_UNAVAILABLE',
      message: 'offline',
    },
  ],
  items: [
    {
      id: 'sig-1',
      chain: 'bsc' as const,
      tokenAddress: '0x1111111111111111111111111111111111111111',
      symbol: 'ALPHA',
      name: 'Alpha Meme',
      imageUrl: null,
      platform: 'pancakeswap',
      url: 'https://gmgn.ai/bsc/token/0x1111111111111111111111111111111111111111',
      lifecycleStage: 'SECONDARY_ACTIVE' as const,
      state: 'ACTIVE_PLATINUM' as const,
      tier: 'PLATINUM' as const,
      marketRegime: 'NORMAL' as const,
      compositeScore: 86,
      confidence: 0.88,
      crossSectionalPercentile: 95,
      priceUsd: 0.025,
      liquidityUsd: 120_000,
      marketCapUsd: 900_000,
      volume1hUsd: 210_000,
      change1hPercent: 19.2,
      holders: 1350,
      smartWalletBuys1h: 3,
      smartWalletSells1h: 0,
      maxPositionUsd: 500,
      antiChaseDeviationPct: 7.4,
      snapshotCount: 4,
      details: {
        gates: [
          { code: 'HONEYPOT', status: 'PASS' as const, detail: '未检测到蜜罐风险' },
          { code: 'LIQUIDITY_FLOOR', status: 'PASS' as const, detail: '流动性满足深度底线' },
        ],
        momentum: [
          {
            channel: 'capital' as const,
            status: 'ACCELERATING' as const,
            score: 82,
            velocity: 4.5,
            acceleration: 1.2,
            summary: '1h量增速 +4.50%/m',
          },
          {
            channel: 'chips' as const,
            status: 'ACCELERATING' as const,
            score: 84,
            velocity: 1.1,
            acceleration: 0.4,
            summary: '追踪钱包 1h 买3/卖0',
          },
          {
            channel: 'price' as const,
            status: 'RISING' as const,
            score: 76,
            velocity: 0.8,
            acceleration: 0.1,
            summary: '价格斜率 +0.80%/m',
          },
          {
            channel: 'attention' as const,
            status: 'RISING' as const,
            score: 71,
            velocity: 0.9,
            acceleration: 0.2,
            summary: '代理热度斜率 +0.90/m',
          },
        ],
        conflicts: [],
        reasons: ['2 维动能加速（capital/chips）'],
        invalidationRules: ['跌破 $0.0195（-22% 结构止损）'],
        degradedReasons: ['SOCIAL_SOURCE_DEFERRED_PROXY_ATTENTION'],
      },
      shadow: {
        triggeredAt: '2026-12-02T11:30:00Z',
        triggerPriceUsd: 0.02,
        peakPriceSinceTrigger: 0.0249,
        troughPriceSinceTrigger: 0.01916,
        mfePercent: 24.5,
        maePercent: -4.2,
        invalidatedAt: null,
        invalidatedPriceUsd: null,
        invalidationReason: null,
      },
      firstSeenAt: '2026-12-02T11:00:00Z',
      lastEvaluatedAt: '2026-12-02T12:00:00Z',
    },
  ],
};

describe('ScannerBoardView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    useWalletUiStore.setState({ activeChain: 'bsc', toastMessage: null });
  });

  it('renders scanner board, source errors, shadow MFE/MAE, expandable attribution, and triggers scan', async () => {
    jest.spyOn(scannerApi, 'getBoard').mockResolvedValue(MOCK_BOARD);
    const triggerSpy = jest.spyOn(scannerApi, 'triggerScan').mockResolvedValue({
      runId: 'run-1',
      chain: 'bsc',
      status: 'PARTIAL',
      marketRegime: 'NORMAL',
      universeCount: 20,
      passedGateCount: 14,
      activeCount: 1,
      platinumCount: 1,
      silverCount: 0,
      sources: MOCK_BOARD.sources,
      startedAt: '2026-12-02T12:00:00Z',
      finishedAt: '2026-12-02T12:00:02Z',
      board: MOCK_BOARD,
    });

    const screen = await renderWithProviders(<ScannerBoardView />);

    await waitFor(() => expect(screen.getByTestId('scanner-board-view')).toBeTruthy());
    expect(screen.getByText('扫链')).toBeTruthy();
    expect(screen.getByText(/耗时 2\.4s/)).toBeTruthy();
    expect(screen.getByText(/快照保留 7 天/)).toBeTruthy();
    expect(screen.getAllByText('ALPHA').length).toBeGreaterThan(0);
    expect(screen.getAllByText('白金命中').length).toBeGreaterThan(0);
    expect(screen.getByTestId('scanner-filter-state-ACTIVE')).toBeTruthy();
    expect(screen.queryByTestId('scanner-filter-state-PLATINUM')).toBeNull();
    expect(screen.queryByTestId('scanner-filter-state-SILVER')).toBeNull();
    expect(screen.getByText(/AGENT_LAUNCHPADS 失败: LAUNCH_UNAVAILABLE/)).toBeTruthy();

    // Expand explainable attribution details
    await fireEvent.press(
      screen.getByTestId('scanner-expand-0x1111111111111111111111111111111111111111'),
    );
    expect(
      screen.getByTestId('scanner-details-0x1111111111111111111111111111111111111111'),
    ).toBeTruthy();
    expect(screen.getByText(/Stage 0 安全硬门槛/)).toBeTruthy();

    // Navigate to chart
    await fireEvent.press(
      screen.getByTestId('scanner-chart-0x1111111111111111111111111111111111111111'),
    );
    expect(router.push).toHaveBeenCalledWith(
      expect.objectContaining({ pathname: '/token/[chain]/[address]' }),
    );

    // Trigger manual scan
    await fireEvent.press(screen.getByTestId('scanner-trigger-btn'));
    await waitFor(() => expect(triggerSpy).toHaveBeenCalledWith('bsc'));
  });

  it('displays transition alerts, marks alerts read, and opens snapshot trajectory detail modal', async () => {
    jest.spyOn(scannerApi, 'getBoard').mockResolvedValue(MOCK_BOARD);
    const markReadSpy = jest.spyOn(scannerApi, 'markAlertRead').mockResolvedValue({ read: true });
    const markAllSpy = jest.spyOn(scannerApi, 'markAllAlertsRead').mockResolvedValue({ updated: 1 });
    const detailSpy = jest.spyOn(scannerApi, 'getSignalDetail').mockResolvedValue({
      signal: MOCK_BOARD.items[0]!,
      snapshots: [
        {
          id: 'snap-1',
          source: 'GMGN_TRENDING',
          priceUsd: 0.021,
          liquidityUsd: 110_000,
          marketCapUsd: 800_000,
          volume1hUsd: 150_000,
          change1hPercent: 12,
          holders: 1280,
          buys1h: 180,
          sells1h: 70,
          smartWalletBuys: 2,
          smartWalletSells: 0,
          rankPosition: 6,
          sampledAt: '2026-12-02T11:50:00Z',
        },
        {
          id: 'snap-2',
          source: 'GMGN_TRENDING',
          priceUsd: 0.025,
          liquidityUsd: 120_000,
          marketCapUsd: 900_000,
          volume1hUsd: 210_000,
          change1hPercent: 19.2,
          holders: 1350,
          buys1h: 240,
          sells1h: 80,
          smartWalletBuys: 3,
          smartWalletSells: 0,
          rankPosition: 2,
          sampledAt: '2026-12-02T12:00:00Z',
        },
      ],
    });

    const screen = await renderWithProviders(<ScannerBoardView />);
    await waitFor(() => expect(screen.getByTestId('scanner-alerts-strip')).toBeTruthy());
    expect(screen.getByText('1 条未读')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('scanner-alerts-mark-all'));
    await waitFor(() => expect(markAllSpy).toHaveBeenCalledWith('bsc'));

    await fireEvent.press(screen.getByTestId('scanner-alert-item-alert-1'));
    await waitFor(() => expect(markReadSpy).toHaveBeenCalledWith('alert-1'));
    await waitFor(() => expect(detailSpy).toHaveBeenCalledWith('sig-1'));
    await waitFor(() => expect(screen.getByTestId('scanner-detail-modal')).toBeTruthy());
    expect(screen.getByText('最近 2 次真实采样记录')).toBeTruthy();
  });

  it('opens shadow report modal from shadow bar and triggers QuickBuy preview from card', async () => {
    jest.spyOn(scannerApi, 'getBoard').mockResolvedValue(MOCK_BOARD);
    const reportSpy = jest.spyOn(scannerApi, 'getShadowReport').mockResolvedValue({
      chain: 'bsc',
      generatedAt: '2026-12-02T12:00:00Z',
      windowDays: 7,
      totalSignals: 50,
      evaluatedCount: 1,
      avgInvalidationProtectionPct: 26.4,
      tierLift: [
        {
          bucket: 'PLATINUM',
          count: 1,
          winRate15Pct: 100,
          avgMfePercent: 24.5,
          medianMfePercent: 24.5,
          avgMaePercent: -4.2,
        },
      ],
      gateFunnel: [{ code: 'LIQUIDITY_FLOOR', failCount: 18, unknownCount: 0 }],
      health: {
        runCount: 6,
        avgDurationMs: 12_000,
        p95DurationMs: 16_000,
        regimeCounts: { HOT: 0, NORMAL: 2, COLD: 4 },
        sourceReliability: [{ source: 'GMGN_TRENDING', total: 6, okCount: 6, failCount: 0 }],
      },
      topWinners: [
        {
          id: 'sig-1',
          symbol: 'ALPHA',
          tokenAddress: '0x1111111111111111111111111111111111111111',
          state: 'ACTIVE_PLATINUM',
          tier: 'PLATINUM',
          triggerPriceUsd: 0.02,
          currentPriceUsd: 0.025,
          mfePercent: 24.5,
          maePercent: -4.2,
          invalidationReason: null,
          triggeredAt: '2026-12-02T11:30:00Z',
        },
      ],
      topDrawdowns: [],
    });

    const screen = await renderWithProviders(<ScannerBoardView />);
    await waitFor(() => expect(screen.getByTestId('scanner-shadow-bar')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('scanner-shadow-bar'));
    await waitFor(() => expect(reportSpy).toHaveBeenCalledWith('bsc', 7));
    await waitFor(() => expect(screen.getByTestId('scanner-shadow-report-modal')).toBeTruthy());
    expect(screen.getByText(/Stage 0 硬门槛拦截分布/)).toBeTruthy();
    expect(screen.getByText(/失效保护均值：\+26\.4%/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('scanner-report-window-30'));
    await waitFor(() => expect(reportSpy).toHaveBeenCalledWith('bsc', 30));

    await fireEvent.press(screen.getByTestId('scanner-shadow-report-close'));
    await fireEvent.press(
      screen.getByTestId('scanner-quote-0x1111111111111111111111111111111111111111'),
    );
    expect(useWalletUiStore.getState().quickBuyTarget?.address).toBe(
      '0x1111111111111111111111111111111111111111',
    );
  });
});
