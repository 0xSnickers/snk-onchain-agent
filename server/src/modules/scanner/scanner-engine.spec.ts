import { classifyMarketRegime, evaluateScanBatch } from "./scanner-engine";
import type {
  ExistingSignalRecord,
  RawCandidateSample,
  SnapshotRecord,
} from "./scanner.types";

function makeSample(
  id: string,
  overrides: Partial<RawCandidateSample> = {},
): RawCandidateSample {
  const addr = `0x${id.padStart(40, "1")}`;
  return {
    chain: "bsc",
    tokenAddress: addr,
    tokenAddressNormalized: addr.toLowerCase(),
    symbol: `T${id}`,
    name: `Token ${id}`,
    imageUrl: null,
    platform: "pancakeswap",
    url: `https://gmgn.ai/bsc/token/${addr}`,
    source: "GMGN_TRENDING",
    priceUsd: 0.02,
    liquidityUsd: 100_000,
    marketCapUsd: 900_000,
    volume1hUsd: 160_000,
    volume24hUsd: 400_000,
    change1hPercent: 16,
    holders: 1200,
    buys1h: 220,
    sells1h: 90,
    smartWalletBuys: 2,
    smartWalletSells: 0,
    smartWalletNetUsd: 1500,
    top10HolderPercent: 18,
    isHoneypot: false,
    renounced: true,
    poolBurnedRatio: 1,
    launchpadProgress: null,
    rankPosition: 3,
    tokenCreatedAt: new Date("2026-11-20T00:00:00Z"),
    sampledAt: new Date("2026-12-02T12:10:00Z"),
    ...overrides,
  };
}

function makeHistory(
  source: string,
  t1: Partial<SnapshotRecord>,
  t2: Partial<SnapshotRecord>,
): SnapshotRecord[] {
  const base = {
    id: "s1",
    source,
    priceUsd: 0.017,
    liquidityUsd: 80_000,
    marketCapUsd: 750_000,
    volume1hUsd: 80_000,
    change1hPercent: 5,
    holders: 1050,
    buys1h: 90,
    sells1h: 60,
    smartWalletBuys: 0,
    smartWalletSells: 0,
    smartWalletNetUsd: 0,
    top10HolderPercent: 20,
    rankPosition: 14,
    sampledAt: new Date("2026-12-02T12:00:00Z"),
  };
  return [
    { ...base, ...t1 },
    {
      ...base,
      id: "s2",
      priceUsd: 0.0182,
      liquidityUsd: 88_000,
      volume1hUsd: 110_000,
      holders: 1110,
      buys1h: 140,
      rankPosition: 9,
      sampledAt: new Date("2026-12-02T12:05:00Z"),
      ...t2,
    },
  ];
}

describe("Scanner Strategy Engine (Stage 0-5)", () => {
  const now = new Date("2026-12-02T12:10:00Z");

  it("keeps single-snapshot tokens in WARMING_UP and never fakes acceleration", () => {
    const samples = [makeSample("a"), makeSample("b"), makeSample("c")];
    const { evaluated } = evaluateScanBatch(samples, new Map(), new Map(), now);
    expect(evaluated[0]!.state).toBe("WARMING_UP");
    expect(evaluated[0]!.tier).toBe("WATCH");
    expect(evaluated[0]!.details.degradedReasons).toContain(
      "SNAPSHOT_WARMING_UP_NO_VELOCITY",
    );
    expect(
      evaluated[0]!.details.momentum.find((m) => m.channel === "capital")!
        .acceleration,
    ).toBeNull();
  });

  it("promotes strong accelerating leader to ACTIVE_PLATINUM with liquidity-impact cap", () => {
    const leader = makeSample("a", {
      priceUsd: 0.02,
      liquidityUsd: 50_000,
      volume1hUsd: 180_000,
      holders: 1240,
      buys1h: 260,
      rankPosition: 2,
    });
    const peer1 = makeSample("b", {
      priceUsd: 0.01,
      volume1hUsd: 40_000,
      change1hPercent: -4,
      holders: 500,
      rankPosition: 16,
      smartWalletBuys: 0,
      smartWalletNetUsd: 0,
    });
    const peer2 = makeSample("c", {
      priceUsd: 0.01,
      volume1hUsd: 35_000,
      change1hPercent: 2,
      holders: 510,
      rankPosition: 18,
      smartWalletBuys: 0,
      smartWalletNetUsd: 0,
    });

    const history = new Map<string, SnapshotRecord[]>([
      [leader.tokenAddressNormalized, makeHistory("GMGN_TRENDING", {}, {})],
    ]);

    const { evaluated } = evaluateScanBatch(
      [leader, peer1, peer2],
      history,
      new Map(),
      now,
    );
    const hit = evaluated.find(
      (e) => e.sample.tokenAddressNormalized === leader.tokenAddressNormalized,
    )!;
    expect(hit.state).toBe("ACTIVE_PLATINUM");
    expect(hit.tier).toBe("PLATINUM");
    // Liquidity = 50,000 -> 1.5% impact cap = 750, capped by Platinum budget 500
    expect(hit.maxPositionUsd).toBe(500);
    expect(hit.triggerPriceUsd).toBe(0.02);
  });

  it("caps position size by 1.5% liquidity impact on shallow pools and blocks platinum in COLD regime", () => {
    const coldSamples = [
      makeSample("a", {
        change1hPercent: -15,
        volume1hUsd: 5_000,
        liquidityUsd: 12_000,
      }),
      makeSample("b", {
        change1hPercent: -8,
        volume1hUsd: 4_000,
        liquidityUsd: 15_000,
      }),
      makeSample("c", {
        change1hPercent: -20,
        volume1hUsd: 6_000,
        liquidityUsd: 15_000,
      }),
    ];
    expect(classifyMarketRegime(coldSamples)).toBe("COLD");

    const history = new Map<string, SnapshotRecord[]>([
      [
        coldSamples[0]!.tokenAddressNormalized,
        makeHistory("GMGN_TRENDING", { volume1hUsd: 2_000 }, { volume1hUsd: 3_200 }),
      ],
    ]);

    const { marketRegime, evaluated } = evaluateScanBatch(
      coldSamples,
      history,
      new Map(),
      now,
    );
    expect(marketRegime).toBe("COLD");
    const first = evaluated[0]!;
    expect(first.tier).not.toBe("PLATINUM");
    if (first.maxPositionUsd !== null) {
      expect(first.maxPositionUsd).toBeLessThanOrEqual(
        Math.round(12_000 * 0.015),
      );
    }
  });

  it("transitions active signal to INVALIDATED on structure stop loss and records shadow MAE", () => {
    const token = makeSample("a", { priceUsd: 0.014 });
    const existing = new Map<string, ExistingSignalRecord>([
      [
        token.tokenAddressNormalized,
        {
          id: "sig-1",
          chain: "bsc",
          tokenAddressNormalized: token.tokenAddressNormalized,
          state: "ACTIVE_SILVER",
          tier: "SILVER",
          liquidityUsd: 100_000,
          triggeredAt: new Date("2026-12-02T11:30:00Z"),
          triggerPriceUsd: 0.02,
          peakPriceSinceTrigger: 0.024,
          troughPriceSinceTrigger: 0.019,
          invalidatedAt: null,
          invalidatedPriceUsd: null,
          invalidationReason: null,
          firstSeenAt: new Date("2026-12-02T11:00:00Z"),
        },
      ],
    ]);

    const { evaluated } = evaluateScanBatch([token], new Map(), existing, now);
    const sig = evaluated[0]!;
    expect(sig.state).toBe("INVALIDATED");
    expect(sig.invalidationReason).toBe("STRUCTURE_STOP_BROKEN");
    expect(sig.peakPriceSinceTrigger).toBe(0.024);
    expect(sig.troughPriceSinceTrigger).toBe(0.014);
  });

  it("never mixes snapshots from different sources when computing derivatives", () => {
    const token = makeSample("a", { source: "GMGN_TRENDING" });
    const mismatchedHistory = new Map<string, SnapshotRecord[]>([
      [
        token.tokenAddressNormalized,
        makeHistory("DEXSCREENER_BOOSTS", {}, {}),
      ],
    ]);
    const { evaluated } = evaluateScanBatch(
      [token],
      mismatchedHistory,
      new Map(),
      now,
    );
    expect(evaluated[0]!.snapshotCount).toBe(1);
    expect(evaluated[0]!.state).toBe("WARMING_UP");
  });

  it("never classifies sell-side dumping (buyRatio < 40%) as positive capital inflow", () => {
    const dumper = makeSample("d", {
      volume1hUsd: 200_000,
      buys1h: 30,
      sells1h: 90, // 25% buy ratio
    });
    const history = new Map<string, SnapshotRecord[]>([
      [dumper.tokenAddressNormalized, makeHistory("GMGN_TRENDING", {}, {})],
    ]);
    const { evaluated } = evaluateScanBatch([dumper], history, new Map(), now);
    const capital = evaluated[0]!.details.momentum.find(
      (m) => m.channel === "capital",
    )!;
    expect(capital.status).toBe("DECELERATING");
  });

  it("keeps COOLING signals tracking MFE/MAE, invalidates on stop loss, and preserves triggeredTier", () => {
    const token = makeSample("c", { priceUsd: 0.015 });
    const existing = new Map<string, ExistingSignalRecord>([
      [
        token.tokenAddressNormalized,
        {
          id: "sig-cool",
          chain: "bsc",
          tokenAddressNormalized: token.tokenAddressNormalized,
          state: "COOLING",
          tier: "WATCH",
          triggeredTier: "PLATINUM",
          liquidityUsd: 100_000,
          triggeredAt: new Date("2026-12-02T11:30:00Z"),
          triggerPriceUsd: 0.02,
          peakPriceSinceTrigger: 0.025,
          troughPriceSinceTrigger: 0.018,
          invalidatedAt: null,
          invalidatedPriceUsd: null,
          postInvalidationLowUsd: null,
          invalidationReason: null,
          firstSeenAt: new Date("2026-12-02T11:00:00Z"),
        },
      ],
    ]);

    const { evaluated } = evaluateScanBatch([token], new Map(), existing, now);
    const sig = evaluated[0]!;
    expect(sig.state).toBe("INVALIDATED");
    expect(sig.invalidationReason).toBe("STRUCTURE_STOP_BROKEN");
    expect(sig.triggeredTier).toBe("PLATINUM");
    expect(sig.troughPriceSinceTrigger).toBe(0.015);
    expect(sig.postInvalidationLowUsd).toBeNull();
  });

  it("invalidates stale live signals via 4h TIME_STOP_EXPIRED when peak gain < 10%", () => {
    const token = makeSample("t", { priceUsd: 0.0205 });
    const existing = new Map<string, ExistingSignalRecord>([
      [
        token.tokenAddressNormalized,
        {
          id: "sig-time",
          chain: "bsc",
          tokenAddressNormalized: token.tokenAddressNormalized,
          state: "ACTIVE_SILVER",
          tier: "SILVER",
          triggeredTier: "SILVER",
          liquidityUsd: 100_000,
          triggeredAt: new Date("2026-12-02T07:50:00Z"), // > 4h before 12:10
          triggerPriceUsd: 0.02,
          peakPriceSinceTrigger: 0.021, // +5% < +10%
          troughPriceSinceTrigger: 0.0195,
          invalidatedAt: null,
          invalidatedPriceUsd: null,
          postInvalidationLowUsd: null,
          invalidationReason: null,
          firstSeenAt: new Date("2026-12-02T07:30:00Z"),
        },
      ],
    ]);

    const { evaluated } = evaluateScanBatch([token], new Map(), existing, now);
    const sig = evaluated[0]!;
    expect(sig.state).toBe("INVALIDATED");
    expect(sig.invalidationReason).toBe("TIME_STOP_EXPIRED");
    expect(sig.triggeredTier).toBe("SILVER");
  });

  it("enforces 60m re-entry cooldown after INVALIDATED and updates postInvalidationLowUsd", () => {
    const token = makeSample("r", {
      priceUsd: 0.011,
      liquidityUsd: 50_000,
      volume1hUsd: 180_000,
      holders: 1240,
      buys1h: 260,
      rankPosition: 2,
    });
    const existing = new Map<string, ExistingSignalRecord>([
      [
        token.tokenAddressNormalized,
        {
          id: "sig-inv",
          chain: "bsc",
          tokenAddressNormalized: token.tokenAddressNormalized,
          state: "INVALIDATED",
          tier: "NONE",
          triggeredTier: "SILVER",
          liquidityUsd: 50_000,
          triggeredAt: new Date("2026-12-02T10:30:00Z"),
          triggerPriceUsd: 0.02,
          peakPriceSinceTrigger: 0.021,
          troughPriceSinceTrigger: 0.015,
          invalidatedAt: new Date("2026-12-02T11:45:00Z"), // 25m ago -> still in 60m cooldown
          invalidatedPriceUsd: 0.015,
          postInvalidationLowUsd: 0.014,
          invalidationReason: "STRUCTURE_STOP_BROKEN",
          firstSeenAt: new Date("2026-12-02T10:00:00Z"),
        },
      ],
    ]);
    const history = new Map<string, SnapshotRecord[]>([
      [token.tokenAddressNormalized, makeHistory("GMGN_TRENDING", {}, {})],
    ]);

    const { evaluated } = evaluateScanBatch([token], history, existing, now);
    const sig = evaluated[0]!;
    expect(sig.state).toBe("INVALIDATED");
    expect(sig.triggeredTier).toBe("SILVER");
    expect(sig.triggerPriceUsd).toBe(0.02);
    expect(sig.postInvalidationLowUsd).toBe(0.011);
  });

  it("applies chain-calibrated regime thresholds (BSC vs Solana)", () => {
    const bsc60k = [
      makeSample("1", { chain: "bsc", volume1hUsd: 60_000, change1hPercent: 10 }),
      makeSample("2", { chain: "bsc", volume1hUsd: 65_000, change1hPercent: 12 }),
      makeSample("3", { chain: "bsc", volume1hUsd: 55_000, change1hPercent: 8 }),
    ];
    const sol60k = bsc60k.map((x) => ({ ...x, chain: "solana" as const }));
    expect(classifyMarketRegime(bsc60k)).toBe("HOT");
    expect(classifyMarketRegime(sol60k)).toBe("NORMAL");
  });

  it("uses launchpadProgress slope as attention proxy for LAUNCHPAD_PRE tokens", () => {
    const lp = makeSample("lp", {
      source: "AGENT_LAUNCHPADS",
      launchpadProgress: 75,
      buys1h: null,
      sells1h: null,
      rankPosition: null,
      holders: 400,
    });
    const history = new Map<string, SnapshotRecord[]>([
      [
        lp.tokenAddressNormalized,
        makeHistory(
          "AGENT_LAUNCHPADS",
          { launchpadProgress: 40, buys1h: null, sells1h: null, rankPosition: null, holders: 300 },
          { launchpadProgress: 55, buys1h: null, sells1h: null, rankPosition: null, holders: 350 },
        ),
      ],
    ]);
    const { evaluated } = evaluateScanBatch([lp], history, new Map(), now);
    const att = evaluated[0]!.details.momentum.find((m) => m.channel === "attention")!;
    expect(att.status).toBe("ACCELERATING");
    expect(att.summary).toContain("内盘进度斜率");
  });

  it("enforces MIGRATED_FRESH lead-lag rule: price+attention without capital/chips cannot enter ACTIVE_SILVER", () => {
    const freshNoCapital = makeSample("f", {
      tokenCreatedAt: new Date("2026-12-02T09:00:00Z"), // <24h -> MIGRATED_FRESH
      priceUsd: 0.021,
      volume1hUsd: 78_000, // slightly declining from 80k -> capital not active
      holders: 1050, // flat -> chips not active
      smartWalletBuys: 0,
      smartWalletSells: 0,
      smartWalletNetUsd: 0,
      rankPosition: 2,
      buys1h: 220,
      sells1h: 90,
    });
    const history = new Map<string, SnapshotRecord[]>([
      [
        freshNoCapital.tokenAddressNormalized,
        makeHistory(
          "GMGN_TRENDING",
          { priceUsd: 0.017, volume1hUsd: 80_000, holders: 1050, rankPosition: 14, buys1h: 90 },
          { priceUsd: 0.0185, volume1hUsd: 79_000, holders: 1050, rankPosition: 8, buys1h: 150 },
        ),
      ],
    ]);
    const { evaluated } = evaluateScanBatch([freshNoCapital], history, new Map(), now);
    expect(evaluated[0]!.lifecycleStage).toBe("MIGRATED_FRESH");
    expect(evaluated[0]!.state).toBe("CANDIDATE");
    expect(evaluated[0]!.tier).toBe("WATCH");
  });

  it("excludes DEXSCREENER_FOLLOWUP samples from marketRegime so dumped follow-ups do not force COLD", () => {
    const primaryHot = [
      makeSample("p1", { volume1hUsd: 80_000, change1hPercent: 18 }),
      makeSample("p2", { volume1hUsd: 90_000, change1hPercent: 22 }),
      makeSample("p3", { volume1hUsd: 70_000, change1hPercent: 15 }),
    ];
    const dumpedFollowUps = [
      makeSample("f1", { source: "DEXSCREENER_FOLLOWUP", volume1hUsd: 2_000, change1hPercent: -45 }),
      makeSample("f2", { source: "DEXSCREENER_FOLLOWUP", volume1hUsd: 1_500, change1hPercent: -60 }),
      makeSample("f3", { source: "DEXSCREENER_FOLLOWUP", volume1hUsd: 1_000, change1hPercent: -50 }),
      makeSample("f4", { source: "DEXSCREENER_FOLLOWUP", volume1hUsd: 1_200, change1hPercent: -35 }),
    ];
    const { marketRegime } = evaluateScanBatch(
      [...primaryHot, ...dumpedFollowUps],
      new Map(),
      new Map(),
      now,
    );
    expect(marketRegime).toBe("HOT");
  });
});
