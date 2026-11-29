import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { parseUnits } from "ethers";
import { PrismaService } from "../../prisma/prisma.service";
import { AppError } from "../../common/http";
import { walletError } from "../wallet/baw-error";
import type { MarketSwapRequest } from "../../../../packages/contracts/src/market-swap";

@Injectable()
export class MarketSwapRepository {
  constructor(private readonly db: PrismaService) {}
  async consume(scope: string, input: MarketSwapRequest) {
    // Unique primary key is the atomic confirmation consumption, retained across restarts.
    const hash = createHash("sha256")
      .update(
        JSON.stringify([
          scope,
          input.chain,
          input.tokenAddress,
          input.payAsset,
          parseUnits(
            input.amount,
            input.chain === "solana" ? 9 : 18,
          ).toString(),
          input.slippage ?? "0.5",
          input.quoteFetchedAt ?? null,
        ]),
      )
      .digest("hex");
    const variant = (8 | (parseInt(hash[16], 16) & 3)).toString(16);
    const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-${variant}${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
    try {
      await this.db.agentRun.create({
        data: {
          id,
          kind: "MARKET_SWAP",
          walletScope: scope,
          status: "EXECUTING",
          summary: "Confirmation consumed before baw submission",
          contextJson: {
            chain: input.chain,
            tokenAddress: input.tokenAddress,
            amount: input.amount,
            payAsset: input.payAsset,
            slippage: input.slippage ?? "0.5",
          },
        },
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      )
        throw new AppError(
          "CONFIRM_CONSUMED",
          "Confirmation already consumed; inspect the previous result before creating a new confirmation",
          409,
        );
      throw error;
    }
    return id;
  }
  submitted(id: string, orderId: string) {
    return this.db.agentRun.update({
      where: { id },
      data: {
        status: "SUBMITTED",
        summary: "baw order submitted; completion is unconfirmed",
        actions: {
          create: {
            seq: 1,
            name: "market.swap",
            decision: "INFO",
            detailJson: { orderId },
          },
        },
      },
    });
  }
  unknown(id: string, error: unknown) {
    const failure = walletError(error);
    return this.db.agentRun.update({
      where: { id },
      data: {
        status: "UNKNOWN",
        summary: "Submission outcome unknown; never automatically replay",
        errorCode: failure.code,
        errorMessage: failure.message,
      },
    });
  }
}
