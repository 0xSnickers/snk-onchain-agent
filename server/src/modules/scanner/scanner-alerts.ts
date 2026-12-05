import type {
  ScannerAlertKind,
  ScannerChain,
  ScannerSignalState,
  ScannerTier,
} from "../../../../packages/contracts/src/scanner";
import type { EvaluatedSignal, ExistingSignalRecord } from "./scanner.types";

export interface PendingScannerAlert {
  chain: ScannerChain;
  signalId: string;
  tokenAddress: string;
  symbol: string;
  kind: ScannerAlertKind;
  fromState: ScannerSignalState;
  toState: ScannerSignalState;
  tier: ScannerTier;
  priceUsd: number | null;
  maxPositionUsd: number | null;
  reason: string;
}

export function detectTransitionAlerts(
  evaluated: EvaluatedSignal[],
  existingByToken: Map<string, ExistingSignalRecord>,
  signalIdByToken: Map<string, string>,
): PendingScannerAlert[] {
  const alerts: PendingScannerAlert[] = [];

  for (const item of evaluated) {
    const norm = item.sample.tokenAddressNormalized;
    const signalId = signalIdByToken.get(norm);
    if (!signalId) continue;

    const prevState = (existingByToken.get(norm)?.state ??
      "WARMING_UP") as ScannerSignalState;
    const nextState = item.state;
    if (prevState === nextState) continue;

    const wasActive =
      prevState === "ACTIVE_PLATINUM" || prevState === "ACTIVE_SILVER";
    const wasLive = wasActive || prevState === "COOLING";

    let kind: ScannerAlertKind | null = null;
    let reason = "";

    if (nextState === "ACTIVE_PLATINUM") {
      kind = "PLATINUM_HIT";
      reason =
        item.details.reasons[0] ??
        `进入白金档（综合 ${item.compositeScore} / P${item.crossSectionalPercentile}）`;
    } else if (nextState === "ACTIVE_SILVER" && !wasActive) {
      kind = "SILVER_HIT";
      reason =
        item.details.reasons[0] ??
        `进入白银档（综合 ${item.compositeScore} / P${item.crossSectionalPercentile}）`;
    } else if (wasActive && nextState === "COOLING") {
      kind = "COOLING_WARN";
      reason = `动能放缓退出活跃区（当前 P${item.crossSectionalPercentile}），注意风控不追高`;
    } else if (wasLive && nextState === "INVALIDATED") {
      kind = "INVALIDATED_EXIT";
      reason = item.invalidationReason ?? "触发硬失效条件退出";
    }

    if (!kind) continue;
    alerts.push({
      chain: item.sample.chain,
      signalId,
      tokenAddress: item.sample.tokenAddress,
      symbol: item.sample.symbol || item.sample.tokenAddress.slice(0, 8),
      kind,
      fromState: prevState,
      toState: nextState,
      tier: item.tier,
      priceUsd: item.sample.priceUsd,
      maxPositionUsd: item.maxPositionUsd,
      reason: reason.slice(0, 240),
    });
  }

  return alerts;
}
