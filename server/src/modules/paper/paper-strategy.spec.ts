import type { ScannerSignalItem } from "../../../../packages/contracts/src/scanner";
import type { WatchRadarSignal } from "../../../../packages/contracts/src/watch";
import {
  computeOrderBudgetUsd,
  evaluatePositionExit,
  isDailyLossBreached,
  selectEntryCandidates,
} from "./paper-strategy";
import { buildPositionTimeline } from "./paper-timeline";
import { DEFAULT_PAPER_CONFIG } from "./paper.types";

function makeScannerSig(
  addr: string,
  state: ScannerSignalItem["state"],
  score = 82,
): ScannerSignalItem {
  return {
    id: `sig-${addr.slice(-4)}`,
    chain: "bsc",
    tokenAddress: addr,
    symbol: "MEME",
    name: "Meme",
    imageUrl: null,
    platform: "pancakeswap",
    url: "https://gmgn.ai/bsc/token/" + addr,
    lifecycleStage: "SECONDARY_ACTIVE",
    state,
    tier: state === "ACTIVE_PLATINUM" ? "PLATINUM" : "SILVER",
    marketRegime: "NORMAL",
    compositeScore: score,
    confidence: 0.85,
    crossSectionalPercentile: 92,
    priceUsd: 0.02,
    liquidityUsd: 80_000,
    marketCapUsd: 600_000,
    volume1hUsd: 120_000,
    change1hPercent: 14,
    holders: 900,
    smartWalletBuys1h: 2,
    smartWalletSells1h: 0,
    maxPositionUsd: 150,
    antiChaseDeviationPct: 6,
    snapshotCount: 4,
    details: {
      gates: [],
      momentum: [],
      conflicts: [],
      reasons: [],
      invalidationRules: [],
      degradedReasons: [],
    },
    shadow: {
      triggeredAt: null,
      triggerPriceUsd: null,
      peakPriceSinceTrigger: null,
      troughPriceSinceTrigger: null,
      mfePercent: null,
      maePercent: null,
      invalidatedAt: null,
      invalidatedPriceUsd: null,
      invalidationReason: null,
    },
    firstSeenAt: "2026-12-04T10:00:00Z",
    lastEvaluatedAt: "2026-12-04T12:00:00Z",
  };
}

function makeRadarSig(addr: string, buyerCount = 2): WatchRadarSignal {
  return {
    id: `rad-${addr.slice(-4)}`,
    chain: "bsc",
    tokenAddress: addr,
    tokenSymbol: "MEME",
    tokenName: "Meme",
    imageUrl: null,
    buyerCount,
    buyTxCount: buyerCount,
    totalBuyUsd: "1200",
    quoteTokenSymbol: "WBNB",
    totalQuoteAmountUi: "2",
    firstBuyAt: "2026-12-04T11:45:00Z",
    lastBuyAt: "2026-12-04T11:55:00Z",
    latestFetchedAt: "2026-12-04T11:56:00Z",
    spanSeconds: 600,
    buyers: [],
  };
}

describe("Paper Trading Strategy & Timeline", () => {
  const addr = "0x1111111111111111111111111111111111111111";
  const now = new Date("2026-12-04T12:00:00Z");

  it("selects FUSION candidates only when both scanner and radar align, respecting cooldown", () => {
    const scannerOnly = selectEntryCandidates({
      chain: "bsc",
      mode: "FUSION",
      config: DEFAULT_PAPER_CONFIG,
      scannerSignals: [makeScannerSig(addr, "ACTIVE_SILVER")],
      radarSignals: [],
      openTokenSet: new Set(),
      cooldownTokenSet: new Set(),
    });
    expect(scannerOnly).toHaveLength(0);

    const fused = selectEntryCandidates({
      chain: "bsc",
      mode: "FUSION",
      config: DEFAULT_PAPER_CONFIG,
      scannerSignals: [makeScannerSig(addr, "ACTIVE_SILVER")],
      radarSignals: [makeRadarSig(addr, 3)],
      openTokenSet: new Set(),
      cooldownTokenSet: new Set(),
    });
    expect(fused).toHaveLength(1);
    expect(fused[0]!.entrySource).toBe("FUSION");

    const cooled = selectEntryCandidates({
      chain: "bsc",
      mode: "FUSION",
      config: DEFAULT_PAPER_CONFIG,
      scannerSignals: [makeScannerSig(addr, "ACTIVE_SILVER")],
      radarSignals: [makeRadarSig(addr, 3)],
      openTokenSet: new Set(),
      cooldownTokenSet: new Set([addr.toLowerCase()]),
    });
    expect(cooled).toHaveLength(0);

    const radarUnknownLiq = selectEntryCandidates({
      chain: "bsc",
      mode: "RADAR_FIRST",
      config: DEFAULT_PAPER_CONFIG,
      scannerSignals: [],
      radarSignals: [makeRadarSig(addr, 3)],
      openTokenSet: new Set(),
      cooldownTokenSet: new Set(),
      radarPriceLookup: new Map([[addr.toLowerCase(), { priceUsd: 0.02, liquidityUsd: null }]]),
    });
    expect(radarUnknownLiq).toHaveLength(0);
  });

  it("evaluates TP1 partial exit, trailing stop, hard stop-loss, smart-money exit, and time-stop", () => {
    const base = {
      entryPriceUsd: 0.02,
      currentPriceUsd: 0.02,
      peakPriceUsd: 0.02,
      partialExitTaken: false,
      openedAt: new Date("2026-12-04T11:00:00Z"),
      scannerState: "ACTIVE_SILVER",
      smartWalletBuys1h: 1,
      smartWalletSells1h: 0,
      smartWalletNetUsd1h: 200,
      config: DEFAULT_PAPER_CONFIG,
      now,
    };

    expect(evaluatePositionExit({ ...base, currentPriceUsd: 0.029, peakPriceUsd: 0.029 })).toEqual({
      action: "PARTIAL_50",
      reason: "TAKE_PROFIT_PARTIAL",
    });
    expect(
      evaluatePositionExit({
        ...base,
        partialExitTaken: true,
        peakPriceUsd: 0.03,
        currentPriceUsd: 0.025, // -16.7% from peak >= 15%
      }),
    ).toEqual({ action: "CLOSE_ALL", reason: "TRAILING_STOP" });
    expect(evaluatePositionExit({ ...base, currentPriceUsd: 0.0155 })).toEqual({
      action: "CLOSE_ALL",
      reason: "STOP_LOSS",
    });
    expect(
      evaluatePositionExit({
        ...base,
        smartWalletBuys1h: 0,
        smartWalletSells1h: 2,
        smartWalletNetUsd1h: -500,
      }),
    ).toEqual({ action: "CLOSE_ALL", reason: "SMART_MONEY_EXIT" });
    expect(
      evaluatePositionExit({
        ...base,
        openedAt: new Date("2026-12-04T07:00:00Z"),
        peakPriceUsd: 0.021,
      }),
    ).toEqual({ action: "CLOSE_ALL", reason: "TIME_STOP" });
  });

  it("respects order budget caps and daily loss circuit breaker", () => {
    expect(
      computeOrderBudgetUsd({
        cashUsd: 1000,
        config: DEFAULT_PAPER_CONFIG,
        scannerMaxPositionUsd: 80,
        sizeMultiplier: 1,
      }),
    ).toBe(80);

    expect(
      isDailyLossBreached({
        initialBalanceUsd: 1000,
        dailyRealizedPnlUsd: -60,
        unrealizedPnlUsd: -25,
        dailyLossLimitPct: 8,
      }),
    ).toBe(true);
  });

  it("builds a 6-step vertical process timeline with active progress and alert states", () => {
    const timeline = buildPositionTimeline({
      position: {
        id: "pos-1",
        chain: "bsc",
        tokenAddress: addr,
        symbol: "ALPHA",
        name: "Alpha",
        imageUrl: null,
        status: "OPEN",
        entrySource: "FUSION",
        signalId: "sig-1",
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
        openedAt: "2026-12-04T11:00:00Z",
        closedAt: null,
      },
      trades: [],
      config: DEFAULT_PAPER_CONFIG,
      now,
    });

    expect(timeline.steps).toHaveLength(6);
    expect(timeline.counts.completed).toBe(3);
    expect(timeline.counts.active).toBe(1);
    expect(timeline.progressPct).toBe(58);
    expect(timeline.steps[3]!.status).toBe("ACTIVE");
    expect(timeline.steps[3]!.calloutText).toContain("TP1 进度");
  });
});
