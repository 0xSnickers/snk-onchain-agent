import type {
  PaperChain,
  PaperEntrySource,
  PaperStrategyConfig,
  PaperTradeSide,
} from "../../../../packages/contracts/src/paper";

export const DEFAULT_PAPER_CONFIG: PaperStrategyConfig = {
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
};

export const MIN_ORDER_USD = 15;

export function normalizePaperConfig(raw: unknown): PaperStrategyConfig {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Partial<
    Record<keyof PaperStrategyConfig, unknown>
  >;
  const num = (
    key: keyof PaperStrategyConfig,
    min: number,
    max: number,
  ): number => {
    const val = Number(obj[key]);
    if (!Number.isFinite(val)) return DEFAULT_PAPER_CONFIG[key];
    return Math.min(max, Math.max(min, val));
  };
  return {
    maxPositionUsd: num("maxPositionUsd", 15, 10_000),
    maxPositionPct: num("maxPositionPct", 0.02, 0.5),
    maxOpenPositions: Math.round(num("maxOpenPositions", 1, 20)),
    dailyLossLimitPct: num("dailyLossLimitPct", 1, 50),
    reentryCooldownMin: Math.round(num("reentryCooldownMin", 5, 1440)),
    radarWindowMin: Math.round(num("radarWindowMin", 5, 240)),
    minRadarWallets: Math.round(num("minRadarWallets", 1, 10)),
    fusionBoostMultiplier: num("fusionBoostMultiplier", 1, 3),
    takeProfitPct: num("takeProfitPct", 10, 500),
    trailingStopPct: num("trailingStopPct", 5, 50),
    stopLossPct: num("stopLossPct", 5, 60),
    maxHoldHours: num("maxHoldHours", 1, 72),
  };
}

export interface TradeOrderIntent {
  chain: PaperChain;
  tokenAddress: string;
  symbol: string;
  side: PaperTradeSide;
  midPriceUsd: number;
  liquidityUsd: number | null;
  /** For BUY: gross USD budget to spend. For SELL: token quantity to sell. */
  amountUsd?: number;
  quantity?: number;
  entrySource: PaperEntrySource;
  reason: string;
  signalId: string | null;
}

export interface ExecutionFill {
  mode: "PAPER" | "LIVE";
  executedPriceUsd: number;
  quantity: number;
  grossUsd: number;
  feeUsd: number;
  slippageUsd: number;
  gasUsd: number;
  /** For BUY: total cash debited (grossUsd + gasUsd). For SELL: net cash credited (grossUsd - feeUsd - gasUsd). */
  netCashDeltaUsd: number;
  txHash: string | null;
}

/**
 * Decouples strategy decision-making from execution venue.
 * PaperExecutionAdapter is active in Phase A/B; LiveWalletExecutionAdapter plugs in for Phase C.
 */
export interface TradeExecutionAdapter {
  readonly mode: "PAPER" | "LIVE";
  execute(intent: TradeOrderIntent): Promise<ExecutionFill>;
}

export function normalizePaperAddress(
  chain: PaperChain,
  address: string,
): string {
  return chain === "bsc" ? address.toLowerCase() : address;
}
