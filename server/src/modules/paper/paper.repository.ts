import { Injectable } from "@nestjs/common";
import {
  Prisma,
  type PaperEquitySnapshot,
  type PaperPortfolio,
  type PaperPosition,
  type PaperTrade,
} from "@prisma/client";
import type {
  PaperChain,
  PaperEntrySource,
  PaperEquityPoint,
  PaperPositionItem,
  PaperPositionStatus,
  PaperStrategyConfig,
  PaperStrategyMode,
  PaperTradeItem,
  PaperTradeSide,
} from "../../../../packages/contracts/src/paper";
import { PrismaService } from "../../prisma/prisma.service";
import { DEFAULT_PAPER_CONFIG, normalizePaperConfig } from "./paper.types";

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function mapPositionRow(r: PaperPosition): PaperPositionItem {
  const currentValueUsd =
    r.status === "OPEN" ? r.remainingQuantity * r.currentPriceUsd : 0;
  const unrealizedPnlUsd =
    r.status === "OPEN" ? currentValueUsd - r.remainingCostUsd : 0;
  const totalPnlUsd = r.realizedPnlUsd + unrealizedPnlUsd;
  const pnlPct = r.costUsd > 0 ? (totalPnlUsd / r.costUsd) * 100 : 0;
  return {
    id: r.id,
    chain: r.chain as PaperChain,
    tokenAddress: r.tokenAddress,
    symbol: r.symbol,
    name: r.name,
    imageUrl: r.imageUrl,
    status: r.status as PaperPositionStatus,
    entrySource: r.entrySource as PaperEntrySource,
    signalId: r.signalId,
    entryPriceUsd: r.entryPriceUsd,
    currentPriceUsd: r.currentPriceUsd,
    peakPriceUsd: r.peakPriceUsd,
    initialQuantity: r.initialQuantity,
    remainingQuantity: r.remainingQuantity,
    costUsd: round2(r.costUsd),
    remainingCostUsd: round2(r.remainingCostUsd),
    currentValueUsd: round2(currentValueUsd),
    realizedPnlUsd: round2(r.realizedPnlUsd),
    unrealizedPnlUsd: round2(unrealizedPnlUsd),
    totalPnlUsd: round2(totalPnlUsd),
    pnlPct: round2(pnlPct),
    partialExitTaken: r.partialExitTaken,
    exitReason: r.exitReason,
    openedAt: r.openedAt.toISOString(),
    closedAt: r.closedAt?.toISOString() ?? null,
  };
}

export function mapTradeRow(r: PaperTrade): PaperTradeItem {
  return {
    id: r.id,
    positionId: r.positionId,
    chain: r.chain as PaperChain,
    tokenAddress: r.tokenAddress,
    symbol: r.symbol,
    side: r.side as PaperTradeSide,
    entrySource: r.entrySource as PaperEntrySource,
    priceUsd: r.priceUsd,
    quantity: r.quantity,
    grossUsd: round2(r.grossUsd),
    feeUsd: round2(r.feeUsd),
    slippageUsd: round2(r.slippageUsd),
    gasUsd: round2(r.gasUsd),
    netUsd: round2(r.netUsd),
    realizedPnlUsd: r.realizedPnlUsd !== null ? round2(r.realizedPnlUsd) : null,
    reason: r.reason,
    signalId: r.signalId,
    executedAt: r.executedAt.toISOString(),
  };
}

export function mapEquityRow(r: PaperEquitySnapshot): PaperEquityPoint {
  return {
    totalEquityUsd: round2(r.totalEquityUsd),
    cashUsd: round2(r.cashUsd),
    positionsValueUsd: round2(r.positionsValueUsd),
    unrealizedPnlUsd: round2(r.unrealizedPnlUsd),
    realizedPnlUsd: round2(r.realizedPnlUsd),
    roiPct: round2(r.roiPct),
    drawdownPct: round2(r.drawdownPct),
    sampledAt: r.sampledAt.toISOString(),
  };
}

@Injectable()
export class PaperRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getOrCreatePortfolio(chain: PaperChain): Promise<PaperPortfolio> {
    const existing = await this.prisma.paperPortfolio.findUnique({
      where: { chain },
    });
    if (existing) return existing;
    return this.prisma.paperPortfolio.create({
      data: {
        chain,
        enabled: false,
        strategyMode: "FUSION",
        initialBalanceUsd: 1000,
        cashUsd: 1000,
        configJson: DEFAULT_PAPER_CONFIG as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async updatePortfolioConfig(
    portfolioId: string,
    patch: {
      enabled?: boolean;
      strategyMode?: PaperStrategyMode;
      config?: PaperStrategyConfig;
    },
  ): Promise<PaperPortfolio> {
    return this.prisma.paperPortfolio.update({
      where: { id: portfolioId },
      data: {
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.strategyMode !== undefined
          ? { strategyMode: patch.strategyMode }
          : {}),
        ...(patch.config !== undefined
          ? {
              configJson: patch.config as unknown as Prisma.InputJsonValue,
            }
          : {}),
      },
    });
  }

  async resetPortfolio(
    chain: PaperChain,
    initialBalanceUsd?: number,
  ): Promise<PaperPortfolio> {
    const portfolio = await this.getOrCreatePortfolio(chain);
    const balance =
      initialBalanceUsd && initialBalanceUsd > 0
        ? initialBalanceUsd
        : portfolio.initialBalanceUsd;
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.paperTrade.deleteMany({ where: { portfolioId: portfolio.id } }),
      this.prisma.paperPosition.deleteMany({
        where: { portfolioId: portfolio.id },
      }),
      this.prisma.paperEquitySnapshot.deleteMany({
        where: { portfolioId: portfolio.id },
      }),
      this.prisma.paperPortfolio.update({
        where: { id: portfolio.id },
        data: {
          initialBalanceUsd: balance,
          cashUsd: balance,
          resetAt: now,
        },
      }),
    ]);
    return this.getOrCreatePortfolio(chain);
  }

  async listOpenPositions(portfolioId: string): Promise<PaperPosition[]> {
    return this.prisma.paperPosition.findMany({
      where: { portfolioId, status: "OPEN" },
      orderBy: { openedAt: "desc" },
    });
  }

  async listClosedPositions(
    portfolioId: string,
    since?: Date,
    limit = 200,
  ): Promise<PaperPosition[]> {
    return this.prisma.paperPosition.findMany({
      where: {
        portfolioId,
        status: "CLOSED",
        ...(since ? { closedAt: { gte: since } } : {}),
      },
      orderBy: { closedAt: "desc" },
      take: limit,
    });
  }

  async findPositionById(id: string): Promise<PaperPosition | null> {
    return this.prisma.paperPosition.findUnique({ where: { id } });
  }

  async listRecentlyClosedTokens(
    portfolioId: string,
    since: Date,
  ): Promise<Set<string>> {
    const rows = await this.prisma.paperPosition.findMany({
      where: {
        portfolioId,
        status: "CLOSED",
        closedAt: { gte: since },
      },
      select: { tokenAddressNormalized: true },
    });
    return new Set(rows.map((r) => r.tokenAddressNormalized));
  }

  async listTrades(
    portfolioId: string,
    since?: Date,
    limit = 50,
  ): Promise<PaperTrade[]> {
    return this.prisma.paperTrade.findMany({
      where: {
        portfolioId,
        ...(since ? { executedAt: { gte: since } } : {}),
      },
      orderBy: { executedAt: "desc" },
      take: limit,
    });
  }

  async listTradesByPosition(positionId: string): Promise<PaperTrade[]> {
    return this.prisma.paperTrade.findMany({
      where: { positionId },
      orderBy: { executedAt: "asc" },
    });
  }

  async getDailyRealizedPnl(portfolioId: string, since: Date): Promise<number> {
    const res = await this.prisma.paperTrade.aggregate({
      where: {
        portfolioId,
        side: "SELL",
        executedAt: { gte: since },
      },
      _sum: { realizedPnlUsd: true },
    });
    return res._sum.realizedPnlUsd ?? 0;
  }

  async getTotalFrictionUsd(portfolioId: string): Promise<number> {
    const res = await this.prisma.paperTrade.aggregate({
      where: { portfolioId },
      _sum: { feeUsd: true, slippageUsd: true, gasUsd: true },
    });
    return round2(
      (res._sum.feeUsd ?? 0) +
        (res._sum.slippageUsd ?? 0) +
        (res._sum.gasUsd ?? 0),
    );
  }

  async updatePositionMark(
    positionId: string,
    currentPriceUsd: number,
    peakPriceUsd: number,
  ): Promise<void> {
    await this.prisma.paperPosition.update({
      where: { id: positionId },
      data: { currentPriceUsd, peakPriceUsd },
    });
  }

  async recordBuy(input: {
    portfolioId: string;
    newCashUsd: number;
    chain: PaperChain;
    tokenAddress: string;
    tokenAddressNormalized: string;
    symbol: string;
    name: string;
    imageUrl: string | null;
    entrySource: PaperEntrySource;
    signalId: string | null;
    priceUsd: number;
    quantity: number;
    grossUsd: number;
    feeUsd: number;
    slippageUsd: number;
    gasUsd: number;
    totalCostUsd: number;
    reason: string;
    now: Date;
  }): Promise<PaperPosition> {
    return this.prisma.$transaction(async (tx) => {
      await tx.paperPortfolio.update({
        where: { id: input.portfolioId },
        data: { cashUsd: { decrement: input.totalCostUsd } },
      });
      const position = await tx.paperPosition.create({
        data: {
          portfolioId: input.portfolioId,
          chain: input.chain,
          tokenAddress: input.tokenAddress,
          tokenAddressNormalized: input.tokenAddressNormalized,
          symbol: input.symbol,
          name: input.name,
          imageUrl: input.imageUrl,
          status: "OPEN",
          entrySource: input.entrySource,
          signalId: input.signalId,
          entryPriceUsd: input.priceUsd,
          currentPriceUsd: input.priceUsd,
          peakPriceUsd: input.priceUsd,
          initialQuantity: input.quantity,
          remainingQuantity: input.quantity,
          costUsd: input.totalCostUsd,
          remainingCostUsd: input.totalCostUsd,
          realizedPnlUsd: 0,
          partialExitTaken: false,
          openedAt: input.now,
        },
      });
      await tx.paperTrade.create({
        data: {
          portfolioId: input.portfolioId,
          positionId: position.id,
          chain: input.chain,
          tokenAddress: input.tokenAddress,
          symbol: input.symbol,
          side: "BUY",
          entrySource: input.entrySource,
          priceUsd: input.priceUsd,
          quantity: input.quantity,
          grossUsd: input.grossUsd,
          feeUsd: input.feeUsd,
          slippageUsd: input.slippageUsd,
          gasUsd: input.gasUsd,
          netUsd: input.totalCostUsd,
          realizedPnlUsd: null,
          reason: input.reason,
          signalId: input.signalId,
          executedAt: input.now,
        },
      });
      return position;
    });
  }

  async recordSell(input: {
    portfolioId: string;
    newCashUsd: number;
    positionId: string;
    chain: PaperChain;
    tokenAddress: string;
    symbol: string;
    entrySource: PaperEntrySource;
    signalId: string | null;
    priceUsd: number;
    quantitySold: number;
    remainingQuantity: number;
    remainingCostUsd: number;
    grossUsd: number;
    feeUsd: number;
    slippageUsd: number;
    gasUsd: number;
    netProceedsUsd: number;
    tradeRealizedPnlUsd: number;
    positionTotalRealizedPnlUsd: number;
    isCloseAll: boolean;
    partialExitTaken: boolean;
    reason: string;
    now: Date;
  }): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.paperPosition.updateMany({
        where: { id: input.positionId, status: "OPEN" },
        data: {
          currentPriceUsd: input.priceUsd,
          remainingQuantity: input.isCloseAll ? 0 : input.remainingQuantity,
          remainingCostUsd: input.isCloseAll ? 0 : input.remainingCostUsd,
          realizedPnlUsd: input.positionTotalRealizedPnlUsd,
          partialExitTaken: input.partialExitTaken,
          ...(input.isCloseAll
            ? {
                status: "CLOSED",
                exitReason: input.reason,
                closedAt: input.now,
              }
            : {}),
        },
      });
      if (updated.count === 0) return false;
      await tx.paperPortfolio.update({
        where: { id: input.portfolioId },
        data: { cashUsd: { increment: input.netProceedsUsd } },
      });
      await tx.paperTrade.create({
        data: {
          portfolioId: input.portfolioId,
          positionId: input.positionId,
          chain: input.chain,
          tokenAddress: input.tokenAddress,
          symbol: input.symbol,
          side: "SELL",
          entrySource: input.entrySource,
          priceUsd: input.priceUsd,
          quantity: input.quantitySold,
          grossUsd: input.grossUsd,
          feeUsd: input.feeUsd,
          slippageUsd: input.slippageUsd,
          gasUsd: input.gasUsd,
          netUsd: input.netProceedsUsd,
          realizedPnlUsd: input.tradeRealizedPnlUsd,
          reason: input.reason,
          signalId: input.signalId,
          executedAt: input.now,
        },
      });
      return true;
    });
  }

  async listEquitySnapshots(
    portfolioId: string,
    since?: Date,
    limit = 200,
  ): Promise<PaperEquitySnapshot[]> {
    const rows = await this.prisma.paperEquitySnapshot.findMany({
      where: {
        portfolioId,
        ...(since ? { sampledAt: { gte: since } } : {}),
      },
      orderBy: { sampledAt: "desc" },
      take: limit,
    });
    return rows.reverse();
  }

  async recordEquitySnapshot(input: {
    portfolioId: string;
    chain: PaperChain;
    totalEquityUsd: number;
    cashUsd: number;
    positionsValueUsd: number;
    unrealizedPnlUsd: number;
    realizedPnlUsd: number;
    roiPct: number;
    drawdownPct: number;
    sampledAt: Date;
  }): Promise<void> {
    await this.prisma.paperEquitySnapshot.create({ data: input });
  }

  getNormalizedConfig(portfolio: PaperPortfolio): PaperStrategyConfig {
    return normalizePaperConfig(portfolio.configJson);
  }
}
