import type {
  PaperEquityPoint,
  PaperPositionItem,
  PaperTradeItem,
} from "../../../../packages/contracts/src/paper";
import { buildPaperAnalytics } from "./paper-analytics";

function makeClosedPos(
  id: string,
  entrySource: PaperPositionItem["entrySource"],
  realizedPnlUsd: number,
  exitReason: string,
): PaperPositionItem {
  return {
    id,
    chain: "bsc",
    tokenAddress: `0x${id.padStart(40, "a")}`,
    symbol: `T${id}`,
    name: `Token ${id}`,
    imageUrl: null,
    status: "CLOSED",
    entrySource,
    signalId: null,
    entryPriceUsd: 0.02,
    currentPriceUsd: 0.02,
    peakPriceUsd: 0.03,
    initialQuantity: 5000,
    remainingQuantity: 0,
    costUsd: 100,
    remainingCostUsd: 0,
    currentValueUsd: 0,
    realizedPnlUsd,
    unrealizedPnlUsd: 0,
    totalPnlUsd: realizedPnlUsd,
    pnlPct: realizedPnlUsd,
    partialExitTaken: realizedPnlUsd > 0,
    exitReason,
    openedAt: "2026-12-04T10:00:00Z",
    closedAt: "2026-12-04T11:30:00Z",
  };
}

describe("buildPaperAnalytics", () => {
  it("computes win rate, profit factor, max drawdown, friction, and source/exit attribution", () => {
    const closed = [
      makeClosedPos("1", "FUSION", 60, "TRAILING_STOP"),
      makeClosedPos("2", "FUSION", 30, "TRAILING_STOP"),
      makeClosedPos("3", "SCANNER", -20, "STOP_LOSS"),
    ];
    const trades: PaperTradeItem[] = [
      {
        id: "t1",
        positionId: "1",
        chain: "bsc",
        tokenAddress: "0x1",
        symbol: "T1",
        side: "BUY",
        entrySource: "FUSION",
        priceUsd: 0.02,
        quantity: 5000,
        grossUsd: 100,
        feeUsd: 0.25,
        slippageUsd: 0.45,
        gasUsd: 0.15,
        netUsd: 100.15,
        realizedPnlUsd: null,
        reason: "FUSION",
        signalId: null,
        executedAt: "2026-12-04T10:00:00Z",
      },
    ];
    const curve: PaperEquityPoint[] = [
      { totalEquityUsd: 1000, cashUsd: 1000, positionsValueUsd: 0, unrealizedPnlUsd: 0, realizedPnlUsd: 0, roiPct: 0, drawdownPct: 0, sampledAt: "2026-12-04T09:00:00Z" },
      { totalEquityUsd: 1100, cashUsd: 1100, positionsValueUsd: 0, unrealizedPnlUsd: 0, realizedPnlUsd: 100, roiPct: 10, drawdownPct: 0, sampledAt: "2026-12-04T10:30:00Z" },
      { totalEquityUsd: 990, cashUsd: 990, positionsValueUsd: 0, unrealizedPnlUsd: 0, realizedPnlUsd: -10, roiPct: -1, drawdownPct: 10, sampledAt: "2026-12-04T11:00:00Z" },
      { totalEquityUsd: 1070, cashUsd: 1070, positionsValueUsd: 0, unrealizedPnlUsd: 0, realizedPnlUsd: 70, roiPct: 7, drawdownPct: 2.73, sampledAt: "2026-12-04T12:00:00Z" },
    ];

    const res = buildPaperAnalytics({
      chain: "bsc",
      windowDays: 7,
      initialBalanceUsd: 1000,
      closedPositions: closed,
      trades,
      equityCurve: curve,
    });

    expect(res.closedCount).toBe(3);
    expect(res.winRatePct).toBeCloseTo(66.67, 2);
    expect(res.profitFactor).toBe(4.5); // 90 / 20
    expect(res.totalRealizedPnlUsd).toBe(70);
    expect(res.avgHoldMinutes).toBe(90);
    expect(res.maxDrawdownPct).toBe(10);
    expect(res.totalFrictionUsd).toBe(0.85);
    expect(res.bySource.find((r) => r.source === "FUSION")).toMatchObject({
      closedCount: 2,
      winCount: 2,
      winRatePct: 100,
      totalPnlUsd: 90,
    });
    expect(res.byExitReason[0]).toEqual({
      reason: "TRAILING_STOP",
      count: 2,
      totalPnlUsd: 90,
    });
  });
});
