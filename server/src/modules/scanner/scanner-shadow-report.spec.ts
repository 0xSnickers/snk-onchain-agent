import type { ScannerScanRun } from "@prisma/client";
import type { ScannerSignalItem } from "../../../../packages/contracts/src/scanner";
import { buildScannerShadowReport } from "./scanner-shadow-report";

function makeSignal(
  id: string,
  state: ScannerSignalItem["state"],
  tier: ScannerSignalItem["tier"],
  mfe: number | null,
  mae: number | null,
  gateFails: string[] = [],
): ScannerSignalItem {
  return {
    id,
    chain: "bsc",
    tokenAddress: `0x${id.padStart(40, "a")}`,
    symbol: `T${id}`,
    name: `Token ${id}`,
    imageUrl: null,
    platform: "pancakeswap",
    url: "https://gmgn.ai/bsc/token/0x1",
    lifecycleStage: "SECONDARY_ACTIVE",
    state,
    tier,
    marketRegime: "NORMAL",
    compositeScore: 80,
    confidence: 0.8,
    crossSectionalPercentile: 90,
    priceUsd: 0.02,
    liquidityUsd: 100_000,
    marketCapUsd: 900_000,
    volume1hUsd: 150_000,
    change1hPercent: 12,
    holders: 1000,
    smartWalletBuys1h: 1,
    smartWalletSells1h: 0,
    maxPositionUsd: 200,
    antiChaseDeviationPct: 5,
    snapshotCount: 4,
    details: {
      gates: gateFails.map((code) => ({ code, status: "FAIL" as const, detail: code })),
      momentum: [],
      conflicts: [],
      reasons: [],
      invalidationRules: [],
      degradedReasons: [],
    },
    shadow: {
      triggeredAt: mfe !== null ? "2026-12-02T10:00:00Z" : null,
      triggerPriceUsd: mfe !== null ? 0.015 : null,
      peakPriceSinceTrigger: mfe !== null ? 0.02 : null,
      troughPriceSinceTrigger: mae !== null ? 0.014 : null,
      mfePercent: mfe,
      maePercent: mae,
      invalidatedAt: state === "INVALIDATED" ? "2026-12-02T11:00:00Z" : null,
      invalidatedPriceUsd: state === "INVALIDATED" ? 0.011 : null,
      invalidationReason: state === "INVALIDATED" ? "STRUCTURE_STOP_BROKEN" : null,
    },
    firstSeenAt: "2026-12-02T09:00:00Z",
    lastEvaluatedAt: "2026-12-02T12:00:00Z",
  };
}

describe("buildScannerShadowReport", () => {
  it("computes tier lift, gate funnel, operational latency, and top winners/drawdowns", () => {
    const signals: ScannerSignalItem[] = [
      makeSignal("1", "ACTIVE_PLATINUM", "PLATINUM", 42.5, -3.1),
      makeSignal("2", "ACTIVE_SILVER", "SILVER", 18.0, -6.5),
      makeSignal("3", "INVALIDATED", "NONE", 4.0, -24.0),
      makeSignal("4", "BLOCKED_GATE", "NONE", null, null, ["LIQUIDITY_FLOOR", "INSIDER_BUNDLER_REDLINE"]),
    ];
    const runs = [
      {
        id: "r1",
        chain: "bsc",
        trigger: "SCHEDULED",
        status: "SUCCEEDED",
        marketRegime: "NORMAL",
        universeCount: 50,
        passedGateCount: 20,
        activeCount: 2,
        platinumCount: 1,
        silverCount: 1,
        sourcesJson: [{ source: "GMGN_TRENDING", ok: true, count: 30, errorCode: null, message: null }],
        startedAt: new Date("2026-12-02T11:00:00.000Z"),
        finishedAt: new Date("2026-12-02T11:00:08.000Z"),
      },
      {
        id: "r2",
        chain: "bsc",
        trigger: "SCHEDULED",
        status: "PARTIAL",
        marketRegime: "COLD",
        universeCount: 20,
        passedGateCount: 5,
        activeCount: 0,
        platinumCount: 0,
        silverCount: 0,
        sourcesJson: [{ source: "GMGN_TRENDING", ok: false, count: 0, errorCode: "GMGN_RATE_LIMITED", message: "429" }],
        startedAt: new Date("2026-12-02T11:03:00.000Z"),
        finishedAt: new Date("2026-12-02T11:03:12.000Z"),
      },
    ] as unknown as ScannerScanRun[];

    const report = buildScannerShadowReport("bsc", signals, runs, 7);

    expect(report.evaluatedCount).toBe(3);
    expect(report.tierLift.find((r) => r.bucket === "PLATINUM")).toMatchObject({
      count: 1,
      winRate15Pct: 100,
      avgMfePercent: 42.5,
    });
    expect(report.gateFunnel.map((g) => g.code)).toContain("LIQUIDITY_FLOOR");
    expect(report.health.runCount).toBe(2);
    expect(report.health.avgDurationMs).toBe(10_000);
    expect(report.health.regimeCounts).toEqual({ HOT: 0, NORMAL: 1, COLD: 1 });
    expect(report.health.sourceReliability[0]).toEqual({
      source: "GMGN_TRENDING",
      total: 2,
      okCount: 1,
      failCount: 1,
    });
    expect(report.topWinners[0]!.symbol).toBe("T1");
    expect(report.topDrawdowns[0]!.symbol).toBe("T3");
  });

  it("attributes invalidated signals back to their original triggeredTier and computes avgInvalidationProtectionPct", () => {
    const platInvalidated = makeSignal("10", "INVALIDATED", "NONE", 8.0, -24.0);
    platInvalidated.shadow.triggeredTier = "PLATINUM";
    platInvalidated.shadow.postInvalidationLowUsd = 0.0077;
    platInvalidated.shadow.invalidationProtectionPct = 30.0;

    const platActive = makeSignal("11", "ACTIVE_PLATINUM", "PLATINUM", 40.0, -4.0);
    platActive.shadow.triggeredTier = "PLATINUM";

    const report = buildScannerShadowReport("bsc", [platInvalidated, platActive], [], 7);
    const platBucket = report.tierLift.find((r) => r.bucket === "PLATINUM")!;
    expect(platBucket.count).toBe(2);
    expect(platBucket.winRate15Pct).toBe(50);
    expect(platBucket.avgMfePercent).toBe(24);
    expect(report.avgInvalidationProtectionPct).toBe(30);
  });
});
