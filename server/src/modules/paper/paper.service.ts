import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import type {
  PaperAnalyticsResponse,
  PaperChain,
  PaperDashboardResponse,
  PaperEntrySource,
  PaperEvaluateResponse,
  PaperPortfolioSummary,
  PaperPositionTimelineResponse,
  PaperStrategyMode,
} from "../../../../packages/contracts/src/paper";
import type { WatchRadarSignal } from "../../../../packages/contracts/src/watch";
import { AppError } from "../../common/http";
import { DexscreenerProvider } from "../market/dexscreener.provider";
import { ScannerRepository } from "../scanner/scanner.repository";
import { ScannerService } from "../scanner/scanner.service";
import { WatchRadarService } from "../watch/watch-radar.service";
import {
  buildPaperAnalytics,
  computeMaxDrawdownPct,
  computeProfitFactor,
} from "./paper-analytics";
import { PaperExecutionAdapter } from "./paper-execution.adapter";
import { buildPositionTimeline } from "./paper-timeline";
import {
  computeOrderBudgetUsd,
  evaluatePositionExit,
  isDailyLossBreached,
  selectEntryCandidates,
} from "./paper-strategy";
import type { PaperConfigPatchDto } from "./paper.dto";
import {
  mapEquityRow,
  mapPositionRow,
  mapTradeRow,
  PaperRepository,
} from "./paper.repository";
import {
  normalizePaperAddress,
  normalizePaperConfig,
} from "./paper.types";

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

@Injectable()
export class PaperService implements OnModuleInit {
  private readonly logger = new Logger(PaperService.name);
  private readonly evalInflight = new Map<
    PaperChain,
    Promise<PaperEvaluateResponse>
  >();
  private readonly lastEvalByChain = new Map<
    PaperChain,
    { atMs: number; result: PaperEvaluateResponse }
  >();
  private readonly evalCooldownMs = (() => {
    const raw = process.env.PAPER_EVAL_COOLDOWN_MS;
    if (raw === undefined || raw.trim() === "") return 10_000;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 10_000;
  })();

  constructor(
    private readonly repo: PaperRepository,
    private readonly executor: PaperExecutionAdapter,
    private readonly scanner: ScannerService,
    private readonly scannerRepo: ScannerRepository,
    private readonly watchRadar: WatchRadarService,
    private readonly dex: DexscreenerProvider,
  ) {}

  onModuleInit() {
    this.scanner.onScanCompleted?.((chain) => {
      void this.handlePostScan(chain);
    });
  }

  private async handlePostScan(chain: PaperChain): Promise<void> {
    try {
      const portfolio = await this.repo.getOrCreatePortfolio(chain);
      if (!portfolio.enabled) return;
      await this.evaluateChain(chain);
    } catch (err) {
      this.logger.warn(
        `Auto paper evaluation after ${chain} scan failed: ${err instanceof Error ? err.message : "unknown"}`,
      );
    }
  }

  async getDashboard(chain: PaperChain): Promise<PaperDashboardResponse> {
    const portfolio = await this.repo.getOrCreatePortfolio(chain);
    const [openRows, closedRows, tradeRows, equityRows, totalFrictionUsd] =
      await Promise.all([
        this.repo.listOpenPositions(portfolio.id),
        this.repo.listClosedPositions(portfolio.id, undefined, 500),
        this.repo.listTrades(portfolio.id, undefined, 50),
        this.repo.listEquitySnapshots(portfolio.id, undefined, 120),
        this.repo.getTotalFrictionUsd(portfolio.id),
      ]);

    const openPositions = openRows.map(mapPositionRow);
    const closedPositions = closedRows.map(mapPositionRow);
    const recentTrades = tradeRows.map(mapTradeRow);
    const equityCurve = equityRows.map(mapEquityRow);

    const positionsValueUsd = round2(
      openPositions.reduce((acc, p) => acc + p.currentValueUsd, 0),
    );
    const unrealizedPnlUsd = round2(
      openPositions.reduce((acc, p) => acc + p.unrealizedPnlUsd, 0),
    );
    const realizedPnlUsd = round2(
      closedPositions.reduce((acc, p) => acc + p.realizedPnlUsd, 0) +
        openPositions.reduce((acc, p) => acc + p.realizedPnlUsd, 0),
    );
    const totalEquityUsd = round2(portfolio.cashUsd + positionsValueUsd);
    const totalPnlUsd = round2(totalEquityUsd - portfolio.initialBalanceUsd);
    const roiPct =
      portfolio.initialBalanceUsd > 0
        ? round2((totalPnlUsd / portfolio.initialBalanceUsd) * 100)
        : 0;

    const closedPnls = closedPositions.map((p) => p.realizedPnlUsd);
    const winCount = closedPnls.filter((v) => v > 0).length;
    const winRatePct =
      closedPnls.length > 0
        ? round2((winCount / closedPnls.length) * 100)
        : null;

    const summary: PaperPortfolioSummary = {
      id: portfolio.id,
      chain,
      enabled: portfolio.enabled,
      strategyMode: portfolio.strategyMode as PaperStrategyMode,
      initialBalanceUsd: round2(portfolio.initialBalanceUsd),
      cashUsd: round2(portfolio.cashUsd),
      positionsValueUsd,
      totalEquityUsd,
      realizedPnlUsd,
      unrealizedPnlUsd,
      totalPnlUsd,
      roiPct,
      maxDrawdownPct: computeMaxDrawdownPct(
        equityCurve,
        portfolio.initialBalanceUsd,
      ),
      openPositionCount: openPositions.length,
      closedPositionCount: closedPositions.length,
      winRatePct,
      profitFactor: computeProfitFactor(closedPnls),
      totalFrictionUsd,
      config: this.repo.getNormalizedConfig(portfolio),
      resetAt: portfolio.resetAt.toISOString(),
      updatedAt: portfolio.updatedAt.toISOString(),
    };

    return {
      portfolio: summary,
      openPositions,
      closedPositions: closedPositions.slice(0, 30),
      recentTrades,
      equityCurve,
    };
  }

  async getAnalytics(
    chain: PaperChain,
    windowDays = 7,
  ): Promise<PaperAnalyticsResponse> {
    const safeDays = Math.min(90, Math.max(1, Math.floor(windowDays || 7)));
    const now = new Date();
    const since = new Date(now.getTime() - safeDays * 86_400_000);
    const portfolio = await this.repo.getOrCreatePortfolio(chain);

    const [closedRows, tradeRows, equityRows] = await Promise.all([
      this.repo.listClosedPositions(portfolio.id, since, 500),
      this.repo.listTrades(portfolio.id, since, 1000),
      this.repo.listEquitySnapshots(portfolio.id, since, 500),
    ]);

    return buildPaperAnalytics({
      chain,
      windowDays: safeDays,
      initialBalanceUsd: portfolio.initialBalanceUsd,
      closedPositions: closedRows.map(mapPositionRow),
      trades: tradeRows.map(mapTradeRow),
      equityCurve: equityRows.map(mapEquityRow),
      now,
    });
  }

  async updateConfig(
    dto: PaperConfigPatchDto,
  ): Promise<PaperDashboardResponse> {
    const chain: PaperChain = dto.chain ?? "bsc";
    const portfolio = await this.repo.getOrCreatePortfolio(chain);
    const currentConfig = this.repo.getNormalizedConfig(portfolio);

    const mergedConfig = normalizePaperConfig({
      ...currentConfig,
      ...(dto.maxPositionUsd !== undefined
        ? { maxPositionUsd: dto.maxPositionUsd }
        : {}),
      ...(dto.maxPositionPct !== undefined
        ? { maxPositionPct: dto.maxPositionPct }
        : {}),
      ...(dto.maxOpenPositions !== undefined
        ? { maxOpenPositions: dto.maxOpenPositions }
        : {}),
      ...(dto.dailyLossLimitPct !== undefined
        ? { dailyLossLimitPct: dto.dailyLossLimitPct }
        : {}),
      ...(dto.reentryCooldownMin !== undefined
        ? { reentryCooldownMin: dto.reentryCooldownMin }
        : {}),
      ...(dto.radarWindowMin !== undefined
        ? { radarWindowMin: dto.radarWindowMin }
        : {}),
      ...(dto.minRadarWallets !== undefined
        ? { minRadarWallets: dto.minRadarWallets }
        : {}),
      ...(dto.fusionBoostMultiplier !== undefined
        ? { fusionBoostMultiplier: dto.fusionBoostMultiplier }
        : {}),
      ...(dto.takeProfitPct !== undefined
        ? { takeProfitPct: dto.takeProfitPct }
        : {}),
      ...(dto.trailingStopPct !== undefined
        ? { trailingStopPct: dto.trailingStopPct }
        : {}),
      ...(dto.stopLossPct !== undefined ? { stopLossPct: dto.stopLossPct } : {}),
      ...(dto.maxHoldHours !== undefined
        ? { maxHoldHours: dto.maxHoldHours }
        : {}),
    });

    await this.repo.updatePortfolioConfig(portfolio.id, {
      enabled: dto.enabled,
      strategyMode: dto.strategyMode,
      config: mergedConfig,
    });
    this.lastEvalByChain.delete(chain);
    return this.getDashboard(chain);
  }

  async resetPortfolio(
    chain: PaperChain,
    initialBalanceUsd?: number,
  ): Promise<PaperDashboardResponse> {
    await this.repo.resetPortfolio(chain, initialBalanceUsd);
    this.lastEvalByChain.delete(chain);
    return this.getDashboard(chain);
  }

  async getPositionTimeline(
    positionId: string,
    now = new Date(),
  ): Promise<PaperPositionTimelineResponse> {
    const pos = await this.repo.findPositionById(positionId);
    if (!pos) {
      throw new AppError(
        "PAPER_POSITION_NOT_FOUND",
        "Paper position not found",
        404,
      );
    }
    const [portfolio, tradeRows] = await Promise.all([
      this.repo.getOrCreatePortfolio(pos.chain as PaperChain),
      this.repo.listTradesByPosition(pos.id),
    ]);
    return buildPositionTimeline({
      position: mapPositionRow(pos),
      trades: tradeRows.map(mapTradeRow),
      config: this.repo.getNormalizedConfig(portfolio),
      now,
    });
  }

  async closePositionManually(
    positionId: string,
    now = new Date(),
  ): Promise<PaperDashboardResponse> {
    const pos = await this.repo.findPositionById(positionId);
    if (!pos) {
      throw new AppError("PAPER_POSITION_NOT_FOUND", "Paper position not found", 404);
    }
    const chain = pos.chain as PaperChain;
    if (pos.status !== "OPEN") {
      return this.getDashboard(chain);
    }

    const portfolio = await this.repo.getOrCreatePortfolio(chain);
    let markPrice = pos.currentPriceUsd;
    let liquidityUsd: number | null = null;

    try {
      const feed = await this.dex.tokensScanFeed(chain, [pos.tokenAddress]);
      const match = feed.items[0];
      if (match?.priceUsd && match.priceUsd > 0) {
        markPrice = match.priceUsd;
        liquidityUsd = match.liquidityUsd;
      }
    } catch {
      // Fallback to last marked price if DexScreener is momentarily unavailable
    }

    const fill = await this.executor.execute({
      chain,
      tokenAddress: pos.tokenAddress,
      symbol: pos.symbol,
      side: "SELL",
      midPriceUsd: markPrice,
      liquidityUsd,
      quantity: pos.remainingQuantity,
      entrySource: pos.entrySource as PaperEntrySource,
      reason: "MANUAL_CLOSE",
      signalId: pos.signalId,
    });

    const tradePnl = fill.netCashDeltaUsd - pos.remainingCostUsd;
    await this.repo.recordSell({
      portfolioId: portfolio.id,
      newCashUsd: round2(portfolio.cashUsd + fill.netCashDeltaUsd),
      positionId: pos.id,
      chain,
      tokenAddress: pos.tokenAddress,
      symbol: pos.symbol,
      entrySource: pos.entrySource as PaperEntrySource,
      signalId: pos.signalId,
      priceUsd: fill.executedPriceUsd,
      quantitySold: fill.quantity,
      remainingQuantity: 0,
      remainingCostUsd: 0,
      grossUsd: fill.grossUsd,
      feeUsd: fill.feeUsd,
      slippageUsd: fill.slippageUsd,
      gasUsd: fill.gasUsd,
      netProceedsUsd: fill.netCashDeltaUsd,
      tradeRealizedPnlUsd: tradePnl,
      positionTotalRealizedPnlUsd: pos.realizedPnlUsd + tradePnl,
      isCloseAll: true,
      partialExitTaken: pos.partialExitTaken,
      reason: "MANUAL_CLOSE",
      now,
    });

    this.lastEvalByChain.delete(chain);
    await this.maybeRecordEquitySnapshot(portfolio.id, chain, now, true);
    return this.getDashboard(chain);
  }

  evaluateChain(
    chain: PaperChain,
    now = new Date(),
  ): Promise<PaperEvaluateResponse> {
    const existing = this.evalInflight.get(chain);
    if (existing) return existing;

    if (this.evalCooldownMs > 0) {
      const recent = this.lastEvalByChain.get(chain);
      if (recent && now.getTime() - recent.atMs < this.evalCooldownMs) {
        return Promise.resolve({
          ...recent.result,
          openedCount: 0,
          closedCount: 0,
          partialExitCount: 0,
          skippedReason: "EVAL_COOLDOWN",
        });
      }
    }

    const task = this.executeEvaluateChain(chain, now)
      .then((res) => {
        this.lastEvalByChain.set(chain, { atMs: now.getTime(), result: res });
        return res;
      })
      .finally(() => {
      if (this.evalInflight.get(chain) === task) {
        this.evalInflight.delete(chain);
      }
    });
    this.evalInflight.set(chain, task);
    return task;
  }

  private async executeEvaluateChain(
    chain: PaperChain,
    now: Date,
  ): Promise<PaperEvaluateResponse> {
    const portfolio = await this.repo.getOrCreatePortfolio(chain);
    const config = this.repo.getNormalizedConfig(portfolio);

    const [board, openRows] = await Promise.all([
      this.scanner.getBoard(chain),
      this.repo.listOpenPositions(portfolio.id),
    ]);

    let radarSignals: WatchRadarSignal[] = [];
    try {
      const radarRes = await this.watchRadar.listConvergenceBuys(
        chain,
        config.radarWindowMin,
        config.minRadarWallets,
      );
      radarSignals = radarRes.items;
    } catch {
      radarSignals = [];
    }

    const oneHourAgo = new Date(now.getTime() - 3_600_000);
    const smartFlows = await this.scannerRepo.getRecentSmartWalletFlows(
      chain,
      oneHourAgo,
    );

    const scannerByNorm = new Map(
      board.items.map((sig) => [
        normalizePaperAddress(chain, sig.tokenAddress),
        sig,
      ]),
    );

    // Fetch live quotes for any open positions or radar signals not currently in scanner board
    const quoteLookup = new Map<
      string,
      { priceUsd: number; liquidityUsd: number | null }
    >();
    const missingAddresses: string[] = [];
    const seenMissing = new Set<string>();
    const enqueueMissing = (address: string) => {
      const norm = normalizePaperAddress(chain, address);
      if (scannerByNorm.has(norm) || seenMissing.has(norm)) return;
      seenMissing.add(norm);
      missingAddresses.push(address);
    };
    for (const pos of openRows) enqueueMissing(pos.tokenAddress);
    for (const rs of radarSignals) enqueueMissing(rs.tokenAddress);

    if (missingAddresses.length > 0) {
      try {
        const feed = await this.dex.tokensScanFeed(chain, missingAddresses);
        for (const item of feed.items) {
          if (item.priceUsd && item.priceUsd > 0) {
            quoteLookup.set(normalizePaperAddress(chain, item.address), {
              priceUsd: item.priceUsd,
              liquidityUsd: item.liquidityUsd,
            });
          }
        }
      } catch {
        // Non-fatal: open positions keep last mark price if DexScreener times out
      }
    }

    let currentCash = portfolio.cashUsd;
    let closedCount = 0;
    let partialExitCount = 0;
    let openedCount = 0;

    // 1. Mark-to-market & evaluate exits for all OPEN positions
    const stillOpenNorms = new Set<string>();
    let totalUnrealizedPnl = 0;

    for (const pos of openRows) {
      const sig = scannerByNorm.get(pos.tokenAddressNormalized);
      const quote = quoteLookup.get(pos.tokenAddressNormalized);
      const livePrice = sig?.priceUsd ?? quote?.priceUsd ?? pos.currentPriceUsd;
      const liveLiquidity = sig?.liquidityUsd ?? quote?.liquidityUsd ?? null;
      const nextPeak = Math.max(pos.peakPriceUsd, livePrice);

      if (livePrice !== pos.currentPriceUsd || nextPeak !== pos.peakPriceUsd) {
        await this.repo.updatePositionMark(pos.id, livePrice, nextPeak);
      }

      const flow = smartFlows.get(pos.tokenAddressNormalized) ?? {
        buys: 0,
        sells: 0,
        netUsd: 0,
      };
      const exitDecision = evaluatePositionExit({
        entryPriceUsd: pos.entryPriceUsd,
        currentPriceUsd: livePrice,
        peakPriceUsd: nextPeak,
        partialExitTaken: pos.partialExitTaken,
        openedAt: pos.openedAt,
        scannerState: sig?.state ?? null,
        smartWalletBuys1h: flow.buys,
        smartWalletSells1h: flow.sells,
        smartWalletNetUsd1h: flow.netUsd,
        config,
        now,
      });

      if (exitDecision.action === "CLOSE_ALL" && exitDecision.reason) {
        const fill = await this.executor.execute({
          chain,
          tokenAddress: pos.tokenAddress,
          symbol: pos.symbol,
          side: "SELL",
          midPriceUsd: livePrice,
          liquidityUsd: liveLiquidity,
          quantity: pos.remainingQuantity,
          entrySource: pos.entrySource as PaperEntrySource,
          reason: exitDecision.reason,
          signalId: pos.signalId,
        });
        const tradePnl = fill.netCashDeltaUsd - pos.remainingCostUsd;
        currentCash = round2(currentCash + fill.netCashDeltaUsd);
        await this.repo.recordSell({
          portfolioId: portfolio.id,
          newCashUsd: currentCash,
          positionId: pos.id,
          chain,
          tokenAddress: pos.tokenAddress,
          symbol: pos.symbol,
          entrySource: pos.entrySource as PaperEntrySource,
          signalId: pos.signalId,
          priceUsd: fill.executedPriceUsd,
          quantitySold: fill.quantity,
          remainingQuantity: 0,
          remainingCostUsd: 0,
          grossUsd: fill.grossUsd,
          feeUsd: fill.feeUsd,
          slippageUsd: fill.slippageUsd,
          gasUsd: fill.gasUsd,
          netProceedsUsd: fill.netCashDeltaUsd,
          tradeRealizedPnlUsd: tradePnl,
          positionTotalRealizedPnlUsd: pos.realizedPnlUsd + tradePnl,
          isCloseAll: true,
          partialExitTaken: pos.partialExitTaken,
          reason: exitDecision.reason,
          now,
        });
        closedCount += 1;
      } else if (exitDecision.action === "PARTIAL_50" && exitDecision.reason) {
        const sellQty = pos.remainingQuantity * 0.5;
        const soldCost = pos.remainingCostUsd * 0.5;
        const remainQty = pos.remainingQuantity - sellQty;
        const remainCost = pos.remainingCostUsd - soldCost;
        const fill = await this.executor.execute({
          chain,
          tokenAddress: pos.tokenAddress,
          symbol: pos.symbol,
          side: "SELL",
          midPriceUsd: livePrice,
          liquidityUsd: liveLiquidity,
          quantity: sellQty,
          entrySource: pos.entrySource as PaperEntrySource,
          reason: exitDecision.reason,
          signalId: pos.signalId,
        });
        const tradePnl = fill.netCashDeltaUsd - soldCost;
        currentCash = round2(currentCash + fill.netCashDeltaUsd);
        await this.repo.recordSell({
          portfolioId: portfolio.id,
          newCashUsd: currentCash,
          positionId: pos.id,
          chain,
          tokenAddress: pos.tokenAddress,
          symbol: pos.symbol,
          entrySource: pos.entrySource as PaperEntrySource,
          signalId: pos.signalId,
          priceUsd: fill.executedPriceUsd,
          quantitySold: fill.quantity,
          remainingQuantity: remainQty,
          remainingCostUsd: remainCost,
          grossUsd: fill.grossUsd,
          feeUsd: fill.feeUsd,
          slippageUsd: fill.slippageUsd,
          gasUsd: fill.gasUsd,
          netProceedsUsd: fill.netCashDeltaUsd,
          tradeRealizedPnlUsd: tradePnl,
          positionTotalRealizedPnlUsd: pos.realizedPnlUsd + tradePnl,
          isCloseAll: false,
          partialExitTaken: true,
          reason: exitDecision.reason,
          now,
        });
        partialExitCount += 1;
        stillOpenNorms.add(pos.tokenAddressNormalized);
        totalUnrealizedPnl += remainQty * livePrice - remainCost;
      } else {
        stillOpenNorms.add(pos.tokenAddressNormalized);
        totalUnrealizedPnl +=
          pos.remainingQuantity * livePrice - pos.remainingCostUsd;
      }
    }

    // 2. Evaluate new entries (respecting enabled flag, daily loss limit, max open positions, cooldown)
    let skippedReason: string | null = null;
    if (!portfolio.enabled) {
      skippedReason = "PORTFOLIO_DISABLED";
    } else {
      const startOfDay = new Date(now);
      startOfDay.setUTCHours(0, 0, 0, 0);
      const dailyRealizedPnlUsd = await this.repo.getDailyRealizedPnl(
        portfolio.id,
        startOfDay,
      );

      if (
        isDailyLossBreached({
          initialBalanceUsd: portfolio.initialBalanceUsd,
          dailyRealizedPnlUsd,
          unrealizedPnlUsd: totalUnrealizedPnl,
          dailyLossLimitPct: config.dailyLossLimitPct,
        })
      ) {
        skippedReason = "DAILY_LOSS_LIMIT_BREACHED";
      } else {
        const cooldownSince = new Date(
          now.getTime() - config.reentryCooldownMin * 60_000,
        );
        const cooldownTokens = await this.repo.listRecentlyClosedTokens(
          portfolio.id,
          cooldownSince,
        );
        const candidates = selectEntryCandidates({
          chain,
          mode: portfolio.strategyMode as PaperStrategyMode,
          config,
          scannerSignals: board.items,
          radarSignals,
          openTokenSet: stillOpenNorms,
          cooldownTokenSet: cooldownTokens,
          radarPriceLookup: quoteLookup,
        });

        for (const cand of candidates) {
          if (stillOpenNorms.size >= config.maxOpenPositions) break;
          const budget = computeOrderBudgetUsd({
            cashUsd: currentCash,
            config,
            scannerMaxPositionUsd: cand.scannerMaxPositionUsd,
            sizeMultiplier: cand.sizeMultiplier,
          });
          if (budget <= 0) break;

          const fill = await this.executor.execute({
            chain,
            tokenAddress: cand.tokenAddress,
            symbol: cand.symbol,
            side: "BUY",
            midPriceUsd: cand.priceUsd,
            liquidityUsd: cand.liquidityUsd,
            amountUsd: budget,
            entrySource: cand.entrySource,
            reason: cand.reason,
            signalId: cand.signalId,
          });

          const totalCost = Math.abs(fill.netCashDeltaUsd);
          if (totalCost > currentCash) continue;
          currentCash = round2(currentCash - totalCost);

          await this.repo.recordBuy({
            portfolioId: portfolio.id,
            newCashUsd: currentCash,
            chain,
            tokenAddress: cand.tokenAddress,
            tokenAddressNormalized: cand.tokenAddressNormalized,
            symbol: cand.symbol,
            name: cand.name,
            imageUrl: cand.imageUrl,
            entrySource: cand.entrySource,
            signalId: cand.signalId,
            priceUsd: fill.executedPriceUsd,
            quantity: fill.quantity,
            grossUsd: fill.grossUsd,
            feeUsd: fill.feeUsd,
            slippageUsd: fill.slippageUsd,
            gasUsd: fill.gasUsd,
            totalCostUsd: totalCost,
            reason: cand.reason,
            now,
          });
          stillOpenNorms.add(cand.tokenAddressNormalized);
          openedCount += 1;
        }
      }
    }

    // 3. Record equity curve snapshot (immediate on trades, 3m throttled otherwise)
    const tradeOccurred =
      openedCount > 0 || closedCount > 0 || partialExitCount > 0;
    await this.maybeRecordEquitySnapshot(portfolio.id, chain, now, tradeOccurred);

    const refreshed = await this.getDashboard(chain);
    return {
      chain,
      evaluatedAt: now.toISOString(),
      openedCount,
      closedCount,
      partialExitCount,
      skippedReason,
      dashboard: refreshed,
    };
  }

  private async maybeRecordEquitySnapshot(
    portfolioId: string,
    chain: PaperChain,
    now: Date,
    force: boolean,
  ): Promise<void> {
    const SNAPSHOT_THROTTLE_MS = 3 * 60_000;
    const dashboard = await this.getDashboard(chain);
    const lastPt = dashboard.equityCurve[dashboard.equityCurve.length - 1];
    if (
      !force &&
      lastPt &&
      now.getTime() - Date.parse(lastPt.sampledAt) < SNAPSHOT_THROTTLE_MS
    ) {
      return;
    }
    const prevPeak = Math.max(
      dashboard.portfolio.initialBalanceUsd,
      ...dashboard.equityCurve.map((pt) => pt.totalEquityUsd),
      dashboard.portfolio.totalEquityUsd,
    );
    const currentDd =
      prevPeak > 0
        ? round2(
            ((prevPeak - dashboard.portfolio.totalEquityUsd) / prevPeak) * 100,
          )
        : 0;
    await this.repo.recordEquitySnapshot({
      portfolioId,
      chain,
      totalEquityUsd: dashboard.portfolio.totalEquityUsd,
      cashUsd: dashboard.portfolio.cashUsd,
      positionsValueUsd: dashboard.portfolio.positionsValueUsd,
      unrealizedPnlUsd: dashboard.portfolio.unrealizedPnlUsd,
      realizedPnlUsd: dashboard.portfolio.realizedPnlUsd,
      roiPct: dashboard.portfolio.roiPct,
      drawdownPct: currentDd,
      sampledAt: now,
    });
  }
}
