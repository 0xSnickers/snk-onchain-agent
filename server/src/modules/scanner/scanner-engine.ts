import type {
  ScannerLifecycleStage,
  ScannerMarketRegime,
  ScannerTier,
} from "../../../../packages/contracts/src/scanner";
import {
  getLifecycleResonanceConfig,
  getScannerChainConfig,
} from "./scanner-config";
import { evaluateMomentumChannels } from "./scanner-derivatives";
import { classifyLifecycleStage, evaluateStageZeroGates } from "./scanner-gates";
import { computeLiquidityCapUsd, resolveSignalTransition } from "./scanner-state";
import type {
  EvaluatedSignal,
  ExistingSignalRecord,
  RawCandidateSample,
  SnapshotRecord,
} from "./scanner.types";

export function classifyMarketRegime(
  samples: RawCandidateSample[],
): ScannerMarketRegime {
  const changes = samples
    .map((s) => s.change1hPercent)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const volumes = samples
    .map((s) => s.volume1hUsd)
    .filter((v): v is number => v !== null && Number.isFinite(v))
    .sort((a, b) => a - b);

  if (changes.length < 3 || volumes.length < 3) return "NORMAL";
  const positiveRatio = changes.filter((v) => v > 0).length / changes.length;
  const medianVol = volumes[Math.floor(volumes.length / 2)]!;

  const cfg = getScannerChainConfig(samples[0]?.chain ?? "bsc");
  if (positiveRatio >= 0.6 && medianVol >= cfg.regimeHotMedianVol1h) return "HOT";
  if (positiveRatio <= 0.3 || medianVol < cfg.regimeColdMedianVol1h) return "COLD";
  return "NORMAL";
}

export function evaluateScanBatch(
  samples: RawCandidateSample[],
  historyByToken: Map<string, SnapshotRecord[]>,
  existingByToken: Map<string, ExistingSignalRecord>,
  now: Date,
): { marketRegime: ScannerMarketRegime; evaluated: EvaluatedSignal[] } {
  const primarySamples = samples.filter(
    (s) => s.source !== "DEXSCREENER_FOLLOWUP",
  );
  const marketRegime = classifyMarketRegime(
    primarySamples.length >= 3 ? primarySamples : samples,
  );

  const drafts = samples.map((sample) => {
    const lifecycleStage = classifyLifecycleStage(sample, now);
    const history = historyByToken.get(sample.tokenAddressNormalized) ?? [];
    const deriv = evaluateMomentumChannels(sample, history);
    const gateResult = evaluateStageZeroGates(
      sample,
      lifecycleStage,
      deriv.antiChaseDeviationPct,
    );

    const conflicts: string[] = [];
    const reasons: string[] = [];
    const degradedReasons = [
      ...new Set([...gateResult.degradedReasons, ...deriv.degradedReasons]),
    ];

    const byChannel = new Map(deriv.momentum.map((m) => [m.channel, m]));
    const priceCh = byChannel.get("price")!;
    const capitalCh = byChannel.get("capital")!;
    const chipsCh = byChannel.get("chips")!;

    if (
      (priceCh.status === "RISING" || priceCh.status === "ACCELERATING") &&
      sample.smartWalletNetUsd < -200
    ) {
      conflicts.push("PRICE_UP_SMART_MONEY_OUT");
    }
    if (
      (capitalCh.status === "RISING" || capitalCh.status === "ACCELERATING") &&
      chipsCh.velocity !== null &&
      chipsCh.velocity <= 0
    ) {
      conflicts.push("VOLUME_UP_HOLDERS_FLAT");
    }
    if (
      sample.liquidityUsd !== null &&
      sample.marketCapUsd !== null &&
      sample.marketCapUsd > 0 &&
      sample.liquidityUsd / sample.marketCapUsd < 0.04
    ) {
      conflicts.push("THIN_LIQ_TO_MC");
    }
    if (
      deriv.antiChaseDeviationPct !== null &&
      deriv.antiChaseDeviationPct > 20
    ) {
      conflicts.push("CHASE_DEVIATION_HIGH");
    }
    if (gateResult.hasUnknownSecurity) {
      conflicts.push("SECURITY_UNVERIFIED");
    }

    const activeChannels = deriv.momentum.filter(
      (m) => m.status === "RISING" || m.status === "ACCELERATING",
    );
    const accelChannels = deriv.momentum.filter(
      (m) => m.status === "ACCELERATING",
    );
    const decelChannels = deriv.momentum.filter(
      (m) => m.status === "DECELERATING",
    );

    if (accelChannels.length > 0) {
      reasons.push(
        `${accelChannels.length} 维动能加速（${accelChannels.map((c) => c.channel).join("/")}）`,
      );
    } else if (activeChannels.length > 0) {
      reasons.push(
        `${activeChannels.length} 维动能正向扩张（${activeChannels.map((c) => c.channel).join("/")}）`,
      );
    }
    if (sample.smartWalletBuys > sample.smartWalletSells) {
      reasons.push(
        `追踪钱包 1h 净买入（买 ${sample.smartWalletBuys} / 卖 ${sample.smartWalletSells}）`,
      );
    }
    if (
      deriv.antiChaseDeviationPct !== null &&
      deriv.antiChaseDeviationPct <= 15
    ) {
      reasons.push(
        `未远离锚点（偏离 ${deriv.antiChaseDeviationPct >= 0 ? "+" : ""}${deriv.antiChaseDeviationPct.toFixed(1)}%）`,
      );
    }

    const numericScores = deriv.momentum
      .map((m) => m.score)
      .filter((s): s is number => s !== null);
    const avgChannelScore =
      numericScores.length > 0
        ? numericScores.reduce((acc, v) => acc + v, 0) / numericScores.length
        : 35;
    const rawScore = gateResult.passed
      ? Math.max(
          0,
          Math.min(
            100,
            avgChannelScore +
              accelChannels.length * 7 +
              activeChannels.length * 4 -
              conflicts.length * 10,
          ),
        )
      : 0;

    return {
      sample,
      lifecycleStage,
      deriv,
      gateResult,
      conflicts,
      reasons,
      degradedReasons,
      activeChannelsCount: activeChannels.length,
      accelChannelsCount: accelChannels.length,
      decelChannelsCount: decelChannels.length,
      hasCapitalOrChipsActive:
        capitalCh.status === "RISING" ||
        capitalCh.status === "ACCELERATING" ||
        chipsCh.status === "RISING" ||
        chipsCh.status === "ACCELERATING",
      rawScore,
    };
  });

  const bucketScores = new Map<ScannerLifecycleStage, number[]>();
  for (const d of drafts) {
    if (!d.gateResult.passed || d.sample.source === "DEXSCREENER_FOLLOWUP") continue;
    const list = bucketScores.get(d.lifecycleStage) ?? [];
    list.push(d.rawScore);
    bucketScores.set(d.lifecycleStage, list);
  }
  for (const list of bucketScores.values()) list.sort((a, b) => a - b);

  const platinumPercentileBar = marketRegime === "HOT" ? 85 : 80;

  const evaluated: EvaluatedSignal[] = drafts.map((d) => {
    const bucket = bucketScores.get(d.lifecycleStage) ?? [];
    const percentile =
      d.gateResult.passed && bucket.length > 0
        ? Math.round(
            (bucket.filter((s) => s <= d.rawScore).length / bucket.length) *
              100,
          )
        : 0;

    const baseConfidence = Math.min(
      1,
      0.35 + d.deriv.sameSourceCount * 0.12 + d.activeChannelsCount * 0.1,
    );
    const confidence = Math.max(
      0.05,
      Math.min(
        1,
        Math.round(
          (baseConfidence -
            d.conflicts.length * 0.14 -
            (d.gateResult.hasUnknownSecurity ? 0.15 : 0)) *
            100,
        ) / 100,
      ),
    );

    const hasSevereConflict =
      d.conflicts.includes("PRICE_UP_SMART_MONEY_OUT") ||
      d.conflicts.includes("VOLUME_UP_HOLDERS_FLAT");
    const antiChase = d.deriv.antiChaseDeviationPct ?? 0;

    let candidateTier: ScannerTier = "NONE";
    if (d.gateResult.passed) {
      const chainCfg = getScannerChainConfig(d.sample.chain);
      const stageCfg = getLifecycleResonanceConfig(d.lifecycleStage);
      const leadLagOk =
        !stageCfg.requireCapitalOrChips || d.hasCapitalOrChipsActive;

      const canPlatinum =
        d.deriv.sameSourceCount >= 3 &&
        leadLagOk &&
        d.activeChannelsCount >= stageCfg.platinumMinActive &&
        d.accelChannelsCount >= stageCfg.platinumMinAccel &&
        !hasSevereConflict &&
        !d.gateResult.hasUnknownSecurity &&
        antiChase <= stageCfg.platinumMaxAntiChase &&
        marketRegime !== "COLD" &&
        percentile >= platinumPercentileBar &&
        (d.lifecycleStage === "LAUNCHPAD_PRE" ||
          (d.sample.liquidityUsd ?? 0) >= chainCfg.platinumLiquidityUsd);

      const canSilver =
        d.deriv.sameSourceCount >= 2 &&
        leadLagOk &&
        d.activeChannelsCount >= stageCfg.silverMinActive &&
        !hasSevereConflict &&
        antiChase <= stageCfg.silverMaxAntiChase &&
        percentile >= (marketRegime === "COLD" ? 75 : 55);

      candidateTier = canPlatinum ? "PLATINUM" : canSilver ? "SILVER" : "WATCH";
    }

    const transition = resolveSignalTransition({
      existing: existingByToken.get(d.sample.tokenAddressNormalized),
      gatePassed: d.gateResult.passed,
      tier: candidateTier,
      currentPrice: d.sample.priceUsd,
      currentLiquidity: d.sample.liquidityUsd,
      sameSourceCount: d.deriv.sameSourceCount,
      decelChannelsCount: d.decelChannelsCount,
      percentile,
      smartMoneyOut: d.conflicts.includes("PRICE_UP_SMART_MONEY_OUT"),
      now,
    });

    return {
      sample: d.sample,
      lifecycleStage: d.lifecycleStage,
      state: transition.state,
      tier: transition.tier,
      marketRegime,
      compositeScore: Math.round(
        Math.max(0, Math.min(100, d.rawScore * 0.7 + percentile * 0.3)),
      ),
      confidence,
      crossSectionalPercentile: percentile,
      maxPositionUsd: computeLiquidityCapUsd(
        transition.tier,
        d.sample.liquidityUsd,
        marketRegime,
      ),
      antiChaseDeviationPct: d.deriv.antiChaseDeviationPct,
      snapshotCount: d.deriv.sameSourceCount,
      details: {
        gates: d.gateResult.gates,
        momentum: d.deriv.momentum,
        conflicts: d.conflicts,
        reasons: d.reasons,
        invalidationRules: transition.invalidationRules,
        degradedReasons: d.degradedReasons,
      },
      triggeredAt: transition.triggeredAt,
      triggeredTier: transition.triggeredTier,
      triggerPriceUsd: transition.triggerPriceUsd,
      peakPriceSinceTrigger: transition.peakPriceSinceTrigger,
      troughPriceSinceTrigger: transition.troughPriceSinceTrigger,
      invalidatedAt: transition.invalidatedAt,
      invalidatedPriceUsd: transition.invalidatedPriceUsd,
      postInvalidationLowUsd: transition.postInvalidationLowUsd,
      invalidationReason: transition.invalidationReason,
    };
  });

  return { marketRegime, evaluated };
}
