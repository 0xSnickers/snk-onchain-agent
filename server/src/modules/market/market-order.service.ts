import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { object } from "../../common/safe-data";
import { AppError } from "../../common/http";
import { BawService } from "../wallet/baw.service";
import { WalletService } from "../wallet/wallet.service";
import { paymentAssets } from "../execution/paid-policy";
import type { MarketOrderStatus } from "../../../../packages/contracts/src/market-swap";

@Injectable()
export class MarketOrderService implements OnModuleDestroy {
  private closed = false;
  private timers = new Map<NodeJS.Timeout, () => void>();
  constructor(
    private readonly db: PrismaService,
    private readonly baw: BawService,
    private readonly wallet: WalletService,
  ) {}
  onModuleDestroy() {
    this.closed = true;
    for (const [timer, resolve] of this.timers) {
      clearTimeout(timer);
      resolve();
    }
    this.timers.clear();
  }
  async status(runId: string): Promise<MarketOrderStatus> {
    const run = await this.db.agentRun.findUnique({
      where: { id: runId },
      include: { actions: true },
    });
    if (!run || run.kind !== "MARKET_SWAP")
      throw new AppError("RUN_NOT_FOUND", "Market swap not found", 404);
    const ctx = object(run.contextJson);
    const address = await this.wallet.connected(
      ctx.chain === "solana" ? "CT_501" : "56",
    );
    const scope =
      ctx.chain === "solana"
        ? `SOLANA:${address}`
        : `EVM:${address.toLowerCase()}`;
    if (scope !== run.walletScope)
      throw new AppError(
        "RUN_NOT_FOUND",
        "Market swap not found for current wallet",
        404,
      );
    const orderId = object(
      run.actions.find((a) => a.name === "market.swap")?.detailJson,
    ).orderId;
    if (typeof orderId !== "string")
      return {
        runId,
        status: "UNKNOWN",
        orderId: null,
        txHash: null,
        actualOutAmount: null,
        refunds: null,
      };
    const data = object(await this.baw.run("orders", { orderId }));
    const order = (Array.isArray(data.list) ? data.list : [])
      .map(object)
      .find((o) => o.orderId === orderId);
    if (!order)
      throw new AppError(
        "ORDER_UNAVAILABLE",
        "baw did not return the submitted order",
        502,
      );
    const sameAddress = (a: unknown, b: unknown) =>
      typeof a === "string" &&
      typeof b === "string" &&
      (ctx.chain === "solana" ? a === b : a.toLowerCase() === b.toLowerCase());
    const fromToken =
      ctx.payAsset === "SOL"
        ? "So11111111111111111111111111111111111111111"
        : paymentAssets[ctx.payAsset as "BNB" | "USDT"];
    if (
      order.chain !== (ctx.chain === "solana" ? "CT_501" : "56") ||
      !sameAddress(order.toToken, ctx.tokenAddress) ||
      !sameAddress(order.fromToken, fromToken)
    )
      throw new AppError(
        "ORDER_UNVERIFIED",
        "baw order chain or tokens differ from the submitted swap",
        502,
      );
    const txHash =
      typeof order.txHash === "string" &&
      (ctx.chain === "solana"
        ? /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(order.txHash)
        : /^0x[0-9a-f]{64}$/i.test(order.txHash))
        ? order.txHash
        : null;
    const status =
      order.status === "FAILED"
        ? "FAILED"
        : order.status === "FINISHED" && txHash
          ? "SUCCEEDED"
          : order.status === "PENDING"
            ? "SUBMITTED"
            : "UNKNOWN";
    const amount = (v: unknown) =>
      typeof v === "string" && /^\d{1,78}(?:\.\d{1,36})?$/.test(v) ? v : null;
    const refunds = Array.isArray(order.refund)
      ? order.refund
          .map(object)
          .filter(
            (r) =>
              amount(r.amount) &&
              typeof r.symbol === "string" &&
              typeof r.tokenAddress === "string",
          )
          .map((r) => ({
            amount: r.amount as string,
            symbol: (r.symbol as string).slice(0, 80),
            tokenAddress: (r.tokenAddress as string).slice(0, 100),
          }))
      : null;
    await this.db.agentRun.update({
      where: { id: runId },
      data: {
        status,
        ...(status === "SUCCEEDED" || status === "FAILED"
          ? { finishedAt: new Date() }
          : {}),
        summary:
          status === "SUCCEEDED"
            ? "baw order FINISHED; inspect actual amounts and any refunds"
            : `baw order ${status}`,
      },
    });
    return {
      runId,
      status,
      orderId,
      txHash,
      actualOutAmount: amount(order.toTokenActualQty),
      refunds,
    };
  }
  async monitor(runId: string) {
    const until = Date.now() + 30000;
    while (!this.closed && Date.now() < until) {
      try {
        if ((await this.status(runId)).status !== "SUBMITTED") return;
      } catch {
        return;
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          this.timers.delete(timer);
          resolve();
        }, 3000);
        this.timers.set(timer, resolve);
      });
    }
  }
}
