import type {
  ScannerGateCheck,
  ScannerLifecycleStage,
} from "../../../../packages/contracts/src/scanner";
import { getScannerChainConfig } from "./scanner-config";
import type { RawCandidateSample } from "./scanner.types";

const MAX_TOP10_PERCENT = 45;
const MAX_BUNDLER_PERCENT = 35;
const MAX_RAT_TRADER_PERCENT = 25;
const MAX_DEV_HOLD_PERCENT = 20;
const MAX_SELL_TAX_PERCENT = 10;

export interface GateEvaluationResult {
  passed: boolean;
  hasUnknownSecurity: boolean;
  gates: ScannerGateCheck[];
  degradedReasons: string[];
}

export function classifyLifecycleStage(
  sample: RawCandidateSample,
  now: Date,
): ScannerLifecycleStage {
  if (
    sample.launchpadProgress !== null &&
    sample.launchpadProgress >= 0 &&
    sample.launchpadProgress < 100
  ) {
    return "LAUNCHPAD_PRE";
  }
  if (sample.tokenCreatedAt) {
    const ageHours =
      (now.getTime() - sample.tokenCreatedAt.getTime()) / 3_600_000;
    if (ageHours >= 0 && ageHours <= 24) {
      return "MIGRATED_FRESH";
    }
  }
  if (sample.marketCapUsd !== null && sample.marketCapUsd < 500_000) {
    return "MIGRATED_FRESH";
  }
  return "SECONDARY_ACTIVE";
}

export function evaluateStageZeroGates(
  sample: RawCandidateSample,
  stage: ScannerLifecycleStage,
  antiChaseDeviationPct: number | null,
): GateEvaluationResult {
  const cfg = getScannerChainConfig(sample.chain);
  const gates: ScannerGateCheck[] = [];
  const degradedReasons: string[] = [];
  let passed = true;
  let hasUnknownSecurity = false;

  // 1. Contract honeypot / mint security check
  if (sample.isHoneypot === true) {
    passed = false;
    gates.push({
      code: "HONEYPOT",
      status: "FAIL",
      detail: "检测到蜜罐或不可卖出风险",
    });
  } else if (sample.isHoneypot === false) {
    gates.push({
      code: "HONEYPOT",
      status: "PASS",
      detail: "未检测到蜜罐风险",
    });
  } else {
    hasUnknownSecurity = true;
    degradedReasons.push("HONEYPOT_CHECK_UNAVAILABLE");
    gates.push({
      code: "HONEYPOT",
      status: "UNKNOWN",
      detail: "上游未返回蜜罐检测结果，禁止视作通过",
    });
  }

  // 2. Liquidity floor or launchpad progress floor (chain-calibrated)
  if (stage === "LAUNCHPAD_PRE") {
    if (sample.launchpadProgress !== null && sample.launchpadProgress >= 20) {
      gates.push({
        code: "LAUNCHPAD_PROGRESS",
        status: "PASS",
        detail: `内盘进度 ${sample.launchpadProgress.toFixed(1)}% 达到观察门槛`,
      });
    } else {
      passed = false;
      gates.push({
        code: "LAUNCHPAD_PROGRESS",
        status: "FAIL",
        detail: "内盘进度不足 20% 或缺失，暂不准入",
      });
    }
  } else if (sample.liquidityUsd === null) {
    hasUnknownSecurity = true;
    degradedReasons.push("LIQUIDITY_MISSING");
    gates.push({
      code: "LIQUIDITY_FLOOR",
      status: "UNKNOWN",
      detail: "流动性字段缺失，禁止高档位评定",
    });
  } else if (sample.liquidityUsd < cfg.minDexLiquidityUsd) {
    passed = false;
    gates.push({
      code: "LIQUIDITY_FLOOR",
      status: "FAIL",
      detail: `流动性 $${Math.round(sample.liquidityUsd).toLocaleString()} 低于 ${sample.chain.toUpperCase()} $${cfg.minDexLiquidityUsd.toLocaleString()} 底线`,
    });
  } else {
    gates.push({
      code: "LIQUIDITY_FLOOR",
      status: "PASS",
      detail: `流动性 $${Math.round(sample.liquidityUsd).toLocaleString()} 满足深度底线`,
    });
  }

  // 3. Top10 chip concentration redline
  if (sample.top10HolderPercent !== null) {
    if (sample.top10HolderPercent > MAX_TOP10_PERCENT) {
      passed = false;
      gates.push({
        code: "TOP10_CONCENTRATION",
        status: "FAIL",
        detail: `Top10 筹码占比 ${sample.top10HolderPercent.toFixed(1)}% 超过 ${MAX_TOP10_PERCENT}% 红线`,
      });
    } else {
      gates.push({
        code: "TOP10_CONCENTRATION",
        status: "PASS",
        detail: `Top10 筹码占比 ${sample.top10HolderPercent.toFixed(1)}% 在可控区间`,
      });
    }
  } else {
    degradedReasons.push("TOP10_DISTRIBUTION_UNAVAILABLE");
    gates.push({
      code: "TOP10_CONCENTRATION",
      status: "UNKNOWN",
      detail: "缺少 Top10 筹码分布，已降级置信度",
    });
  }

  // 4. Contract mint/ownership renounced & LP burn/lock checks
  if (sample.renounced === false) {
    if (sample.chain === "solana") {
      passed = false;
      gates.push({
        code: "MINT_AUTHORITY",
        status: "FAIL",
        detail: "Solana 铸币权限未弃权，存在无限增发风险",
      });
    } else {
      hasUnknownSecurity = true;
      degradedReasons.push("CONTRACT_NOT_RENOUNCED");
      gates.push({
        code: "CONTRACT_OWNERSHIP",
        status: "UNKNOWN",
        detail: "合约所有权未弃权，禁止评为白金档",
      });
    }
  } else if (sample.renounced === true) {
    gates.push({
      code: sample.chain === "solana" ? "MINT_AUTHORITY" : "CONTRACT_OWNERSHIP",
      status: "PASS",
      detail:
        sample.chain === "solana"
          ? "Solana 铸币权限已弃权"
          : "合约所有权已弃权",
    });
  }

  if (stage !== "LAUNCHPAD_PRE") {
    if (sample.poolBurnedRatio !== null) {
      if (sample.poolBurnedRatio < cfg.minPoolBurnedRatio) {
        const pct = (sample.poolBurnedRatio * 100).toFixed(0);
        if (stage === "MIGRATED_FRESH") {
          passed = false;
          gates.push({
            code: "LP_BURN_LOCK",
            status: "FAIL",
            detail: `新迁移池子 LP 销毁/锁定仅 ${pct}%（低于 ${(cfg.minPoolBurnedRatio * 100).toFixed(0)}%），存在撤池风险`,
          });
        } else {
          hasUnknownSecurity = true;
          degradedReasons.push("LP_BURN_LOW");
          gates.push({
            code: "LP_BURN_LOCK",
            status: "UNKNOWN",
            detail: `池子 LP 销毁/锁定比例偏低（${pct}%），禁止评为白金档`,
          });
        }
      } else {
        gates.push({
          code: "LP_BURN_LOCK",
          status: "PASS",
          detail: `池子 LP 销毁/锁定 ${(sample.poolBurnedRatio * 100).toFixed(0)}% 达标`,
        });
      }
    } else {
      degradedReasons.push("LP_BURN_UNAVAILABLE");
      gates.push({
        code: "LP_BURN_LOCK",
        status: "UNKNOWN",
        detail: "缺少 LP 销毁/锁定数据，已降级置信度",
      });
    }
  }

  // 5. Anti-manipulation & contract authority redlines (freeze, tax, bundler/rat/dev)
  if (sample.renouncedFreeze === false) {
    passed = false;
    gates.push({
      code: "FREEZE_AUTHORITY",
      status: "FAIL",
      detail: "Solana 冻结权限未弃权，存在锁仓作恶风险",
    });
  }
  if (sample.sellTaxPercent != null && sample.sellTaxPercent > MAX_SELL_TAX_PERCENT) {
    passed = false;
    gates.push({
      code: "SELL_TAX",
      status: "FAIL",
      detail: `卖出税率 ${sample.sellTaxPercent.toFixed(1)}% 超过 ${MAX_SELL_TAX_PERCENT}% 红线`,
    });
  }
  if (
    (sample.bundlerRatePercent != null && sample.bundlerRatePercent > MAX_BUNDLER_PERCENT) ||
    (sample.ratTraderPercent != null && sample.ratTraderPercent > MAX_RAT_TRADER_PERCENT) ||
    (sample.devHoldPercent != null && sample.devHoldPercent > MAX_DEV_HOLD_PERCENT)
  ) {
    passed = false;
    gates.push({
      code: "INSIDER_BUNDLER_REDLINE",
      status: "FAIL",
      detail: `控盘红线触发（Bundler ${sample.bundlerRatePercent?.toFixed(1) ?? "—"}% / 老鼠仓 ${sample.ratTraderPercent?.toFixed(1) ?? "—"}% / Dev ${sample.devHoldPercent?.toFixed(1) ?? "—"}%）`,
    });
  }

  // 6. Extreme chase circuit breaker (chain-calibrated, prefer not chasing highs)
  const hit1hBreaker =
    sample.change1hPercent !== null &&
    sample.change1hPercent > cfg.max1hChangeCircuitBreaker;
  const hitAnchorBreaker =
    antiChaseDeviationPct !== null &&
    antiChaseDeviationPct > cfg.maxAntiChaseDeviationPct;

  if (hit1hBreaker || hitAnchorBreaker) {
    passed = false;
    gates.push({
      code: "ANTI_CHASE_BREAKER",
      status: "FAIL",
      detail: hit1hBreaker
        ? `1h 涨幅 ${sample.change1hPercent!.toFixed(1)}% 触发防追高熔断`
        : `相对近期锚点偏离 +${antiChaseDeviationPct!.toFixed(1)}% 触发防追高熔断`,
    });
  } else {
    gates.push({
      code: "ANTI_CHASE_BREAKER",
      status: "PASS",
      detail: "未触发极端追高熔断",
    });
  }

  return { passed, hasUnknownSecurity, gates, degradedReasons };
}
