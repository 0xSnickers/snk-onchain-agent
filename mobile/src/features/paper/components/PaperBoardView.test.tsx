import { fireEvent, waitFor } from '@testing-library/react-native';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { renderWithProviders } from '@/test/render';
import { paperApi } from '../api/paperApi';
import { PaperBoardView } from './PaperBoardView';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
}));

const MOCK_DASHBOARD = {
  portfolio: {
    id: 'port-1',
    chain: 'bsc' as const,
    enabled: true,
    strategyMode: 'FUSION' as const,
    initialBalanceUsd: 1000,
    cashUsd: 900,
    positionsValueUsd: 120,
    totalEquityUsd: 1020,
    realizedPnlUsd: 0,
    unrealizedPnlUsd: 20,
    totalPnlUsd: 20,
    roiPct: 2,
    maxDrawdownPct: 1.5,
    openPositionCount: 1,
    closedPositionCount: 2,
    winRatePct: 100,
    profitFactor: 3.5,
    totalFrictionUsd: 1.4,
    config: {
      maxPositionUsd: 100,
      maxPositionPct: 0.2,
      maxOpenPositions: 5,
      dailyLossLimitPct: 8,
      reentryCooldownMin: 60,
      radarWindowMin: 30,
      minRadarWallets: 2,
      fusionBoostMultiplier: 1.5,
      takeProfitPct: 40,
      trailingStopPct: 15,
      stopLossPct: 20,
      maxHoldHours: 4,
    },
    resetAt: '2026-12-04T00:00:00Z',
    updatedAt: '2026-12-04T12:00:00Z',
  },
  openPositions: [
    {
      id: 'pos-1',
      chain: 'bsc' as const,
      tokenAddress: '0x1111111111111111111111111111111111111111',
      symbol: 'ALPHA',
      name: 'Alpha',
      imageUrl: null,
      status: 'OPEN' as const,
      entrySource: 'FUSION' as const,
      signalId: 'sig-1',
      entryPriceUsd: 0.02,
      currentPriceUsd: 0.024,
      peakPriceUsd: 0.025,
      initialQuantity: 5000,
      remainingQuantity: 5000,
      costUsd: 100,
      remainingCostUsd: 100,
      currentValueUsd: 120,
      realizedPnlUsd: 0,
      unrealizedPnlUsd: 20,
      totalPnlUsd: 20,
      pnlPct: 20,
      partialExitTaken: false,
      exitReason: null,
      openedAt: '2026-12-04T11:00:00Z',
      closedAt: null,
    },
  ],
  recentTrades: [],
  equityCurve: [
    { totalEquityUsd: 1000, cashUsd: 1000, positionsValueUsd: 0, unrealizedPnlUsd: 0, realizedPnlUsd: 0, roiPct: 0, drawdownPct: 0, sampledAt: '2026-12-04T10:00:00Z' },
    { totalEquityUsd: 1020, cashUsd: 900, positionsValueUsd: 120, unrealizedPnlUsd: 20, realizedPnlUsd: 0, roiPct: 2, drawdownPct: 0, sampledAt: '2026-12-04T12:00:00Z' },
  ],
};

describe('PaperBoardView & Vertical Process Timeline', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    useWalletUiStore.setState({ activeChain: 'bsc', toastMessage: null });
  });

  it('renders paper trading KPIs, positions, and opens the 6-stage vertical process timeline modal', async () => {
    jest.spyOn(paperApi, 'getDashboard').mockResolvedValue(MOCK_DASHBOARD);
    const timelineSpy = jest.spyOn(paperApi, 'getPositionTimeline').mockResolvedValue({
      position: MOCK_DASHBOARD.openPositions[0]!,
      progressPct: 58,
      currentStageTitle: '持仓盯市与分批止盈（+40%）进行中',
      counts: { completed: 3, active: 1, alert: 0, pending: 2 },
      steps: [
        {
          stepNumber: 1,
          code: 'SIGNAL_CAPTURED',
          title: '信号捕获与融合判定',
          status: 'COMPLETED',
          timestamp: '2026-12-04T11:00:00Z',
          metaLabel: '扫链 + 雷达双引擎共振',
          description: '双引擎共振命中',
          calloutText: null,
        },
        {
          stepNumber: 4,
          code: 'HOLDING_AND_TP',
          title: '持仓盯市与分批止盈（+40%）',
          status: 'ACTIVE',
          timestamp: '2026-12-04T12:00:00Z',
          metaLabel: '持仓 1.0 小时',
          description: '实时盯市监控中',
          calloutText: '当前节点 · TP1 进度 63% · 实时盈亏 +20.0%',
        },
      ],
    });

    const screen = await renderWithProviders(<PaperBoardView />);
    await waitFor(() => expect(screen.getByTestId('paper-board-view')).toBeTruthy());
    expect(screen.getByText('$1020.00')).toBeTruthy();
    expect(screen.getByText('ALPHA')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('paper-pos-timeline-pos-1'));
    await waitFor(() => expect(timelineSpy).toHaveBeenCalledWith('pos-1'));
    await waitFor(() => expect(screen.getByTestId('paper-timeline-modal')).toBeTruthy());
    expect(screen.getByText('58%')).toBeTruthy();
    expect(screen.getByText(/TP1 进度 63%/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('paper-timeline-close'));
    const resetSpy = jest.spyOn(paperApi, 'resetPortfolio').mockResolvedValue(MOCK_DASHBOARD);
    await fireEvent.press(screen.getByTestId('paper-reset-btn'));
    expect(resetSpy).not.toHaveBeenCalled();
    expect(screen.getByText('确认重置？')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('paper-reset-btn'));
    await waitFor(() => expect(resetSpy).toHaveBeenCalledWith('bsc', 1000));
  });
});
