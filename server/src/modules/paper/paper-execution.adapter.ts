import { Injectable } from "@nestjs/common";
import type {
  ExecutionFill,
  TradeExecutionAdapter,
  TradeOrderIntent,
} from "./paper.types";

const BASE_SLIPPAGE_RATIO = 0.003; // 0.30%
const MAX_IMPACT_RATIO = 0.05; // 5.00% cap
const IMPACT_MULTIPLIER = 1.5;
const DEX_FEE_RATIO = 0.0025; // 0.25%
const GAS_USD_BY_CHAIN = {
  bsc: 0.15,
  solana: 0.05,
} as const;

function round4(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}

@Injectable()
export class PaperExecutionAdapter implements TradeExecutionAdapter {
  readonly mode = "PAPER" as const;

  async execute(intent: TradeOrderIntent): Promise<ExecutionFill> {
    const mid = intent.midPriceUsd;
    if (!Number.isFinite(mid) || mid <= 0) {
      throw new Error("Paper execution requires positive midPriceUsd");
    }

    const gasUsd = GAS_USD_BY_CHAIN[intent.chain] ?? 0.15;
    const safeLiquidity = Math.max(10_000, intent.liquidityUsd ?? 10_000);

    if (intent.side === "BUY") {
      const grossUsd = intent.amountUsd ?? 0;
      if (!Number.isFinite(grossUsd) || grossUsd <= 0) {
        throw new Error("Paper BUY requires positive amountUsd");
      }
      const impactRatio = Math.min(
        MAX_IMPACT_RATIO,
        (grossUsd / safeLiquidity) * IMPACT_MULTIPLIER,
      );
      const totalSlipRatio = BASE_SLIPPAGE_RATIO + impactRatio;
      const executedPriceUsd = mid * (1 + totalSlipRatio);
      const feeUsd = round4(grossUsd * DEX_FEE_RATIO);
      const slippageUsd = round4(grossUsd * totalSlipRatio);
      const netSpendForTokens = Math.max(0, grossUsd - feeUsd);
      const quantity = netSpendForTokens / executedPriceUsd;

      return {
        mode: "PAPER",
        executedPriceUsd,
        quantity,
        grossUsd: round4(grossUsd),
        feeUsd,
        slippageUsd,
        gasUsd,
        netCashDeltaUsd: -round4(grossUsd + gasUsd),
        txHash: null,
      };
    }

    // SELL
    const quantity = intent.quantity ?? 0;
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Paper SELL requires positive quantity");
    }
    const midGrossUsd = quantity * mid;
    const impactRatio = Math.min(
      MAX_IMPACT_RATIO,
      (midGrossUsd / safeLiquidity) * IMPACT_MULTIPLIER,
    );
    const totalSlipRatio = BASE_SLIPPAGE_RATIO + impactRatio;
    const executedPriceUsd = mid * (1 - totalSlipRatio);
    const grossUsd = quantity * executedPriceUsd;
    const feeUsd = round4(grossUsd * DEX_FEE_RATIO);
    const slippageUsd = round4(midGrossUsd * totalSlipRatio);
    const netProceedsUsd = Math.max(0, round4(grossUsd - feeUsd - gasUsd));

    return {
      mode: "PAPER",
      executedPriceUsd,
      quantity,
      grossUsd: round4(grossUsd),
      feeUsd,
      slippageUsd,
      gasUsd,
      netCashDeltaUsd: netProceedsUsd,
      txHash: null,
    };
  }
}
