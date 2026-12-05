import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { object } from "../../common/safe-data";
import { requireExecution } from "../../config/agent-env";
import { BawService } from "../wallet/baw.service";
import { WalletService } from "../wallet/wallet.service";
import { commandArgs } from "../wallet/command-args";
import { paymentAssets, assertAudit } from "../execution/paid-policy";
import { ResearchProvider } from "../research/research.provider";
import { AgentLeaseRepository } from "../agent-runs/lease.repository";
import { MarketSwapRepository } from "./market-swap.repository";
import { bawQuote } from "./baw-market-quote";
import { MarketOrderService } from "./market-order.service";
import type {
  MarketSwapRequest,
  MarketSwapResult,
} from "../../../../packages/contracts/src/market-swap";

@Injectable()
export class MarketExecutionProvider {
  constructor(
    private readonly baw: BawService,
    private readonly wallet: WalletService,
    private readonly swaps: MarketSwapRepository,
    private readonly leases: AgentLeaseRepository,
    private readonly research: ResearchProvider,
    private readonly orders: MarketOrderService,
  ) {}
  submit(input: MarketSwapRequest): Promise<MarketSwapResult> {
    return this.wallet.withExecution(async () => {
      await this.wallet.connected(input.chain === "bsc" ? "56" : "CT_501");
      return this.leases.withLease("wallet-execution", () =>
        this.execute(input),
      );
    });
  }
  private async execute(input: MarketSwapRequest): Promise<MarketSwapResult> {
    const chainId = input.chain === "bsc" ? "56" : "CT_501";
    const address = await this.wallet.connected(chainId);
    requireExecution();
    if (input.chain === "solana") {
      // The installed CLI 1.12 supports CT_501. Check this wallet's actual chain availability too.
      const chains = await this.baw.run<unknown>("chains");
      if (
        !Array.isArray(chains) ||
        !chains.some((c) => object(c).binanceChainId === "CT_501")
      )
        throw new AppError(
          "WALLET_CHAIN_UNSUPPORTED",
          "baw wallet chains does not include CT_501",
          409,
        );
    }
    const fromToken =
      input.payAsset === "SOL"
        ? "So11111111111111111111111111111111111111111"
        : paymentAssets[input.payAsset as "BNB" | "USDT"];
    const args = {
      chainId,
      fromToken,
      toToken: input.tokenAddress,
      amount: input.amount,
      slippage: input.slippage ?? "0.5",
    };
    commandArgs("swap", args); // Validate the complete allowlisted command before any consumption.
    if (fromToken.toLowerCase() === input.tokenAddress.toLowerCase())
      throw new AppError(
        "INVALID_TRADE",
        "Payment and target tokens must differ",
        400,
      );
    if (input.chain === "bsc" && /(?:4444|ffff)$/i.test(input.tokenAddress))
      throw new AppError(
        "EXCLUSIVE_ROUTE_REQUIRES_REVIEW",
        "Launchpad suffix requires a separate Agent ID route review",
        409,
      );
    const trusted =
      input.chain === "bsc" &&
      [
        ...Object.values(paymentAssets),
        "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
      ].some((a) => a.toLowerCase() === input.tokenAddress.toLowerCase());
    if (!trusted)
      assertAudit(await this.research.audit(chainId, input.tokenAddress));
    const quote = bawQuote(await this.baw.run("quote", args), input, fromToken);
    if ((await this.wallet.connected(chainId)) !== address)
      throw new AppError(
        "WALLET_CHANGED",
        "Wallet changed during quote; confirm again",
        409,
      );
    if (Date.parse(quote.expiresAt) <= Date.now())
      throw new AppError(
        "QUOTE_EXPIRED",
        "baw quote expired before submission",
        409,
      );
    const scope =
      input.chain === "bsc"
        ? `EVM:${address.toLowerCase()}`
        : `SOLANA:${address}`;
    const runId = await this.swaps.consume(scope, input);
    // No retries after this point: timeout, interruption, malformed receipt and storage failure are UNKNOWN.
    try {
      const result = object(await this.baw.run("swap", args));
      if (
        typeof result.orderId !== "string" ||
        !/^[a-zA-Z0-9_.-]{1,160}$/.test(result.orderId)
      )
        throw new AppError(
          "EXECUTION_UNKNOWN",
          "baw returned no usable order ID; do not resubmit",
          409,
        );
      await this.swaps.submitted(runId, result.orderId);
      void this.orders.monitor(runId);
      return {
        status: "SUBMITTED",
        chain: input.chain,
        walletScope: scope,
        txHash: null,
        orderId: result.orderId,
        quote,
        runId,
      };
    } catch (error) {
      // The consumed EXECUTING row remains a replay barrier even if final storage is down.
      try {
        await this.swaps.unknown(runId, error);
      } catch {
        /* Never retry a submission. */
      }
      throw error;
    }
  }
}
