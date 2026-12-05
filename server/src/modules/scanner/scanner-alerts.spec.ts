import { detectTransitionAlerts } from "./scanner-alerts";
import type { EvaluatedSignal, ExistingSignalRecord } from "./scanner.types";

function makeEvaluated(
  addr: string,
  state: EvaluatedSignal["state"],
  tier: EvaluatedSignal["tier"],
  invalidationReason: string | null = null,
): EvaluatedSignal {
  return {
    sample: {
      chain: "bsc",
      tokenAddress: addr,
      tokenAddressNormalized: addr.toLowerCase(),
      symbol: "MEME",
      name: "Meme",
      imageUrl: null,
      platform: "pancakeswap",
      url: "https://gmgn.ai/bsc/token/" + addr,
      source: "GMGN_TRENDING",
      priceUsd: 0.02,
      liquidityUsd: 80_000,
      marketCapUsd: 600_000,
      volume1hUsd: 120_000,
      volume24hUsd: null,
      change1hPercent: 12,
      holders: 900,
      buys1h: 120,
      sells1h: 60,
      smartWalletBuys: 2,
      smartWalletSells: 0,
      smartWalletNetUsd: 800,
      top10HolderPercent: 18,
      isHoneypot: false,
      renounced: true,
      poolBurnedRatio: 1,
      launchpadProgress: null,
      rankPosition: 3,
      tokenCreatedAt: null,
      sampledAt: new Date("2026-12-02T12:00:00Z"),
    },
    lifecycleStage: "SECONDARY_ACTIVE",
    state,
    tier,
    marketRegime: "NORMAL",
    compositeScore: 84,
    confidence: 0.85,
    crossSectionalPercentile: 92,
    maxPositionUsd: tier === "PLATINUM" ? 500 : tier === "SILVER" ? 200 : null,
    antiChaseDeviationPct: 6,
    snapshotCount: 4,
    details: {
      gates: [],
      momentum: [],
      conflicts: [],
      reasons: ["2 维动能加速（capital/chips）"],
      invalidationRules: [],
      degradedReasons: [],
    },
    triggeredAt: new Date("2026-12-02T12:00:00Z"),
    triggerPriceUsd: 0.02,
    peakPriceSinceTrigger: 0.02,
    troughPriceSinceTrigger: 0.02,
    invalidatedAt: state === "INVALIDATED" ? new Date("2026-12-02T12:00:00Z") : null,
    invalidatedPriceUsd: state === "INVALIDATED" ? 0.015 : null,
    invalidationReason,
  };
}

function makeExisting(
  addr: string,
  state: string,
): ExistingSignalRecord {
  return {
    id: "sig-1",
    chain: "bsc",
    tokenAddressNormalized: addr.toLowerCase(),
    state,
    tier: "SILVER",
    liquidityUsd: 80_000,
    triggeredAt: null,
    triggerPriceUsd: null,
    peakPriceSinceTrigger: null,
    troughPriceSinceTrigger: null,
    invalidatedAt: null,
    invalidatedPriceUsd: null,
    invalidationReason: null,
    firstSeenAt: new Date("2026-12-02T11:00:00Z"),
  };
}

describe("detectTransitionAlerts", () => {
  const addr = "0x1111111111111111111111111111111111111111";
  const ids = new Map([[addr.toLowerCase(), "sig-1"]]);

  it("emits PLATINUM_HIT on upgrade from SILVER, and SILVER_HIT from CANDIDATE", () => {
    const plat = detectTransitionAlerts(
      [makeEvaluated(addr, "ACTIVE_PLATINUM", "PLATINUM")],
      new Map([[addr.toLowerCase(), makeExisting(addr, "ACTIVE_SILVER")]]),
      ids,
    );
    expect(plat).toHaveLength(1);
    expect(plat[0]!.kind).toBe("PLATINUM_HIT");

    const silver = detectTransitionAlerts(
      [makeEvaluated(addr, "ACTIVE_SILVER", "SILVER")],
      new Map([[addr.toLowerCase(), makeExisting(addr, "CANDIDATE")]]),
      ids,
    );
    expect(silver).toHaveLength(1);
    expect(silver[0]!.kind).toBe("SILVER_HIT");
  });

  it("emits COOLING_WARN and INVALIDATED_EXIT only when leaving active states, not on steady state", () => {
    expect(
      detectTransitionAlerts(
        [makeEvaluated(addr, "ACTIVE_SILVER", "SILVER")],
        new Map([[addr.toLowerCase(), makeExisting(addr, "ACTIVE_SILVER")]]),
        ids,
      ),
    ).toHaveLength(0);

    const cooling = detectTransitionAlerts(
      [makeEvaluated(addr, "COOLING", "WATCH")],
      new Map([[addr.toLowerCase(), makeExisting(addr, "ACTIVE_SILVER")]]),
      ids,
    );
    expect(cooling[0]!.kind).toBe("COOLING_WARN");

    const invalid = detectTransitionAlerts(
      [makeEvaluated(addr, "INVALIDATED", "NONE", "STRUCTURE_STOP_BROKEN")],
      new Map([[addr.toLowerCase(), makeExisting(addr, "ACTIVE_PLATINUM")]]),
      ids,
    );
    expect(invalid[0]!.kind).toBe("INVALIDATED_EXIT");
    expect(invalid[0]!.reason).toBe("STRUCTURE_STOP_BROKEN");

    const fromCooling = detectTransitionAlerts(
      [makeEvaluated(addr, "INVALIDATED", "NONE", "TIME_STOP_EXPIRED")],
      new Map([[addr.toLowerCase(), makeExisting(addr, "COOLING")]]),
      ids,
    );
    expect(fromCooling).toHaveLength(1);
    expect(fromCooling[0]!.kind).toBe("INVALIDATED_EXIT");
    expect(fromCooling[0]!.reason).toBe("TIME_STOP_EXPIRED");
  });
});
