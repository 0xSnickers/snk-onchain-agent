import {
  classifyLifecycleStage,
  evaluateStageZeroGates,
} from "./scanner-gates";
import type { RawCandidateSample } from "./scanner.types";

function makeSample(
  overrides: Partial<RawCandidateSample> = {},
): RawCandidateSample {
  return {
    chain: "bsc",
    tokenAddress: "0x1111111111111111111111111111111111111111",
    tokenAddressNormalized: "0x1111111111111111111111111111111111111111",
    symbol: "MEME",
    name: "Meme Token",
    imageUrl: null,
    platform: "pancakeswap",
    url: "https://gmgn.ai/bsc/token/0x1111111111111111111111111111111111111111",
    source: "GMGN_TRENDING",
    priceUsd: 0.01,
    liquidityUsd: 80_000,
    marketCapUsd: 600_000,
    volume1hUsd: 90_000,
    volume24hUsd: 240_000,
    change1hPercent: 18,
    holders: 800,
    buys1h: 120,
    sells1h: 60,
    smartWalletBuys: 2,
    smartWalletSells: 0,
    smartWalletNetUsd: 1200,
    top10HolderPercent: 18,
    isHoneypot: false,
    renounced: true,
    poolBurnedRatio: 1,
    launchpadProgress: null,
    rankPosition: 5,
    tokenCreatedAt: new Date("2026-12-01T00:00:00Z"),
    sampledAt: new Date("2026-12-02T12:00:00Z"),
    ...overrides,
  };
}

describe("Scanner Stage 0 Hard Gates", () => {
  const now = new Date("2026-12-02T12:00:00Z");

  it("classifies launchpad pre-migration, fresh migrated, and secondary active tokens", () => {
    expect(
      classifyLifecycleStage(makeSample({ launchpadProgress: 72 }), now),
    ).toBe("LAUNCHPAD_PRE");
    expect(
      classifyLifecycleStage(
        makeSample({ tokenCreatedAt: new Date("2026-12-02T06:00:00Z") }),
        now,
      ),
    ).toBe("MIGRATED_FRESH");
    expect(
      classifyLifecycleStage(
        makeSample({
          tokenCreatedAt: new Date("2026-11-20T00:00:00Z"),
          marketCapUsd: 2_500_000,
        }),
        now,
      ),
    ).toBe("SECONDARY_ACTIVE");
  });

  it("blocks honeypot, thin liquidity, concentrated top10, and extreme chase", () => {
    expect(
      evaluateStageZeroGates(
        makeSample({ isHoneypot: true }),
        "SECONDARY_ACTIVE",
        5,
      ).passed,
    ).toBe(false);

    expect(
      evaluateStageZeroGates(
        makeSample({ liquidityUsd: 4_500 }),
        "SECONDARY_ACTIVE",
        5,
      ).passed,
    ).toBe(false);

    expect(
      evaluateStageZeroGates(
        makeSample({ top10HolderPercent: 52 }),
        "SECONDARY_ACTIVE",
        5,
      ).passed,
    ).toBe(false);

    expect(
      evaluateStageZeroGates(
        makeSample({ change1hPercent: 220 }),
        "SECONDARY_ACTIVE",
        5,
      ).passed,
    ).toBe(false);

    expect(
      evaluateStageZeroGates(makeSample(), "SECONDARY_ACTIVE", 48).passed,
    ).toBe(false);

    expect(
      evaluateStageZeroGates(
        makeSample({ chain: "solana", renouncedFreeze: false }),
        "SECONDARY_ACTIVE",
        5,
      ).passed,
    ).toBe(false);

    expect(
      evaluateStageZeroGates(
        makeSample({ sellTaxPercent: 15 }),
        "SECONDARY_ACTIVE",
        5,
      ).passed,
    ).toBe(false);

    expect(
      evaluateStageZeroGates(
        makeSample({ bundlerRatePercent: 42 }),
        "SECONDARY_ACTIVE",
        5,
      ).passed,
    ).toBe(false);
  });

  it("never treats missing security fields as verified pass", () => {
    const res = evaluateStageZeroGates(
      makeSample({ isHoneypot: null, top10HolderPercent: null }),
      "SECONDARY_ACTIVE",
      6,
    );
    expect(res.passed).toBe(true);
    expect(res.hasUnknownSecurity).toBe(true);
    expect(res.degradedReasons).toContain("HONEYPOT_CHECK_UNAVAILABLE");
    expect(res.degradedReasons).toContain("TOP10_DISTRIBUTION_UNAVAILABLE");
  });

  it("enforces Solana mint authority, fresh LP burn floor, and per-chain liquidity thresholds", () => {
    const solMint = evaluateStageZeroGates(
      makeSample({ chain: "solana", renounced: false }),
      "SECONDARY_ACTIVE",
      5,
    );
    expect(solMint.passed).toBe(false);
    expect(solMint.gates.some((g) => g.code === "MINT_AUTHORITY" && g.status === "FAIL")).toBe(true);

    const bscUnrenounced = evaluateStageZeroGates(
      makeSample({ chain: "bsc", renounced: false }),
      "SECONDARY_ACTIVE",
      5,
    );
    expect(bscUnrenounced.passed).toBe(true);
    expect(bscUnrenounced.hasUnknownSecurity).toBe(true);
    expect(bscUnrenounced.degradedReasons).toContain("CONTRACT_NOT_RENOUNCED");

    const lowLpFresh = evaluateStageZeroGates(
      makeSample({ poolBurnedRatio: 0.2 }),
      "MIGRATED_FRESH",
      5,
    );
    expect(lowLpFresh.passed).toBe(false);
    expect(lowLpFresh.gates.some((g) => g.code === "LP_BURN_LOCK" && g.status === "FAIL")).toBe(true);

    expect(
      evaluateStageZeroGates(makeSample({ chain: "bsc", liquidityUsd: 11_000 }), "SECONDARY_ACTIVE", 5).passed,
    ).toBe(true);
    expect(
      evaluateStageZeroGates(makeSample({ chain: "solana", liquidityUsd: 11_000 }), "SECONDARY_ACTIVE", 5).passed,
    ).toBe(false);
  });
});
