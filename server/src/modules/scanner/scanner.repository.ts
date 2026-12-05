import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type {
  ScannerChain,
  ScannerMarketRegime,
  ScannerSourceStatus,
} from "../../../../packages/contracts/src/scanner";
import { PrismaService } from "../../prisma/prisma.service";
import type { SmartWalletFlow } from "./scanner-feed.provider";
import {
  normalizeScannerAddress,
  type EvaluatedSignal,
  type ExistingSignalRecord,
  type FollowUpSignalSeed,
  type RawCandidateSample,
  type SnapshotRecord,
} from "./scanner.types";

function buildSignalUpsertFields(e: EvaluatedSignal, now: Date) {
  return {
    symbol: e.sample.symbol,
    name: e.sample.name,
    imageUrl: e.sample.imageUrl,
    platform: e.sample.platform,
    url: e.sample.url,
    lifecycleStage: e.lifecycleStage,
    state: e.state,
    tier: e.tier,
    marketRegime: e.marketRegime,
    compositeScore: e.compositeScore,
    confidence: e.confidence,
    crossSectionalPercentile: e.crossSectionalPercentile,
    priceUsd: e.sample.priceUsd,
    liquidityUsd: e.sample.liquidityUsd,
    marketCapUsd: e.sample.marketCapUsd,
    volume1hUsd: e.sample.volume1hUsd,
    change1hPercent: e.sample.change1hPercent,
    holders: e.sample.holders,
    smartWalletBuys1h: e.sample.smartWalletBuys,
    smartWalletSells1h: e.sample.smartWalletSells,
    maxPositionUsd: e.maxPositionUsd,
    antiChaseDeviationPct: e.antiChaseDeviationPct,
    snapshotCount: e.snapshotCount,
    detailsJson: e.details as unknown as Prisma.InputJsonValue,
    triggeredAt: e.triggeredAt,
    triggeredTier: e.triggeredTier ?? null,
    triggerPriceUsd: e.triggerPriceUsd,
    peakPriceSinceTrigger: e.peakPriceSinceTrigger,
    troughPriceSinceTrigger: e.troughPriceSinceTrigger,
    invalidatedAt: e.invalidatedAt,
    invalidatedPriceUsd: e.invalidatedPriceUsd,
    postInvalidationLowUsd: e.postInvalidationLowUsd ?? null,
    invalidationReason: e.invalidationReason,
    lastEvaluatedAt: now,
  };
}

@Injectable()
export class ScannerRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getRecentSmartWalletFlows(
    chain: ScannerChain,
    since: Date,
  ): Promise<Map<string, SmartWalletFlow>> {
    const events = await this.prisma.watchedWalletEvent.findMany({
      where: {
        chain,
        blockTime: { gte: since },
        direction: { in: ["BUY", "SELL"] },
      },
      select: { tokenAddress: true, direction: true, valueUsd: true },
      take: 1000,
    });

    const map = new Map<string, SmartWalletFlow>();
    for (const ev of events) {
      const norm = normalizeScannerAddress(chain, ev.tokenAddress);
      const cur = map.get(norm) ?? { buys: 0, sells: 0, netUsd: 0 };
      const usdVal = ev.valueUsd ? Number(ev.valueUsd) : 0;
      const safeUsd = Number.isFinite(usdVal) && usdVal > 0 ? usdVal : 0;
      if (ev.direction === "BUY") {
        cur.buys += 1;
        cur.netUsd += safeUsd;
      } else if (ev.direction === "SELL") {
        cur.sells += 1;
        cur.netUsd -= safeUsd;
      }
      map.set(norm, cur);
    }
    return map;
  }

  async getRecentSnapshotsByTokens(
    chain: ScannerChain,
    normalizedAddresses: string[],
    since: Date,
  ): Promise<Map<string, SnapshotRecord[]>> {
    if (normalizedAddresses.length === 0) return new Map();
    const rows = await this.prisma.scannerSnapshot.findMany({
      where: {
        chain,
        tokenAddressNormalized: { in: normalizedAddresses },
        sampledAt: { gte: since },
      },
      orderBy: { sampledAt: "asc" },
    });

    const map = new Map<string, SnapshotRecord[]>();
    for (const r of rows) {
      const list = map.get(r.tokenAddressNormalized) ?? [];
      list.push({
        id: r.id,
        source: r.source,
        priceUsd: r.priceUsd,
        liquidityUsd: r.liquidityUsd,
        marketCapUsd: r.marketCapUsd,
        volume1hUsd: r.volume1hUsd,
        change1hPercent: r.change1hPercent,
        holders: r.holders,
        buys1h: r.buys1h,
        sells1h: r.sells1h,
        smartWalletBuys: r.smartWalletBuys,
        smartWalletSells: r.smartWalletSells,
        smartWalletNetUsd: r.smartWalletNetUsd,
        top10HolderPercent: r.top10HolderPercent,
        launchpadProgress: r.launchpadProgress,
        rankPosition: r.rankPosition,
        sampledAt: r.sampledAt,
      });
      map.set(r.tokenAddressNormalized, list);
    }
    return map;
  }

  async getExistingSignalsByTokens(
    chain: ScannerChain,
    normalizedAddresses: string[],
  ): Promise<Map<string, ExistingSignalRecord>> {
    if (normalizedAddresses.length === 0) return new Map();
    const rows = await this.prisma.scannerSignal.findMany({
      where: { chain, tokenAddressNormalized: { in: normalizedAddresses } },
    });
    const map = new Map<string, ExistingSignalRecord>();
    for (const r of rows) {
      map.set(r.tokenAddressNormalized, {
        id: r.id,
        chain: r.chain,
        tokenAddressNormalized: r.tokenAddressNormalized,
        state: r.state,
        tier: r.tier,
        triggeredTier: r.triggeredTier,
        liquidityUsd: r.liquidityUsd,
        triggeredAt: r.triggeredAt,
        triggerPriceUsd: r.triggerPriceUsd,
        peakPriceSinceTrigger: r.peakPriceSinceTrigger,
        troughPriceSinceTrigger: r.troughPriceSinceTrigger,
        invalidatedAt: r.invalidatedAt,
        invalidatedPriceUsd: r.invalidatedPriceUsd,
        postInvalidationLowUsd: r.postInvalidationLowUsd,
        invalidationReason: r.invalidationReason,
        firstSeenAt: r.firstSeenAt,
      });
    }
    return map;
  }

  async saveSnapshots(samples: RawCandidateSample[]): Promise<void> {
    if (samples.length === 0) return;
    await this.prisma.scannerSnapshot.createMany({
      data: samples.map((s) => ({
        chain: s.chain,
        tokenAddress: s.tokenAddress,
        tokenAddressNormalized: s.tokenAddressNormalized,
        symbol: s.symbol,
        name: s.name,
        imageUrl: s.imageUrl,
        platform: s.platform,
        source: s.source,
        priceUsd: s.priceUsd,
        liquidityUsd: s.liquidityUsd,
        marketCapUsd: s.marketCapUsd,
        volume1hUsd: s.volume1hUsd,
        volume24hUsd: s.volume24hUsd,
        change1hPercent: s.change1hPercent,
        holders: s.holders,
        buys1h: s.buys1h,
        sells1h: s.sells1h,
        smartWalletBuys: s.smartWalletBuys,
        smartWalletSells: s.smartWalletSells,
        smartWalletNetUsd: s.smartWalletNetUsd,
        top10HolderPercent: s.top10HolderPercent,
        isHoneypot: s.isHoneypot,
        renounced: s.renounced,
        renouncedFreeze: s.renouncedFreeze ?? null,
        bundlerRatePercent: s.bundlerRatePercent ?? null,
        ratTraderPercent: s.ratTraderPercent ?? null,
        devHoldPercent: s.devHoldPercent ?? null,
        sellTaxPercent: s.sellTaxPercent ?? null,
        poolBurnedRatio: s.poolBurnedRatio,
        launchpadProgress: s.launchpadProgress,
        rankPosition: s.rankPosition,
        tokenCreatedAt: s.tokenCreatedAt,
        sampledAt: s.sampledAt,
      })),
    });
  }

  async upsertSignals(
    evaluated: EvaluatedSignal[],
    now: Date,
  ): Promise<Map<string, string>> {
    const idByToken = new Map<string, string>();
    if (evaluated.length === 0) return idByToken;
    const rows = await this.prisma.$transaction(
      evaluated.map((e) => {
        const shared = buildSignalUpsertFields(e, now);
        return this.prisma.scannerSignal.upsert({
          where: {
            chain_tokenAddressNormalized: {
              chain: e.sample.chain,
              tokenAddressNormalized: e.sample.tokenAddressNormalized,
            },
          },
          create: {
            chain: e.sample.chain,
            tokenAddress: e.sample.tokenAddress,
            tokenAddressNormalized: e.sample.tokenAddressNormalized,
            firstSeenAt: now,
            ...shared,
          },
          update: shared,
          select: { id: true, tokenAddressNormalized: true },
        });
      }),
    );
    for (const r of rows) idByToken.set(r.tokenAddressNormalized, r.id);
    return idByToken;
  }

  async recordScanRun(input: {
    chain: ScannerChain;
    trigger: "MANUAL" | "SCHEDULED";
    status: "SUCCEEDED" | "PARTIAL" | "FAILED";
    marketRegime: ScannerMarketRegime;
    universeCount: number;
    passedGateCount: number;
    activeCount: number;
    platinumCount: number;
    silverCount: number;
    sources: ScannerSourceStatus[];
    startedAt: Date;
    finishedAt: Date;
  }) {
    return this.prisma.scannerScanRun.create({
      data: {
        chain: input.chain,
        trigger: input.trigger,
        status: input.status,
        marketRegime: input.marketRegime,
        universeCount: input.universeCount,
        passedGateCount: input.passedGateCount,
        activeCount: input.activeCount,
        platinumCount: input.platinumCount,
        silverCount: input.silverCount,
        sourcesJson: input.sources as unknown as Prisma.InputJsonValue,
        startedAt: input.startedAt,
        finishedAt: input.finishedAt,
      },
    });
  }

  async listFollowUpSignals(
    chain: ScannerChain,
    invalidatedSince: Date,
    limit = 30,
  ): Promise<FollowUpSignalSeed[]> {
    const rows = await this.prisma.scannerSignal.findMany({
      where: {
        chain,
        OR: [
          { state: { in: ["ACTIVE_PLATINUM", "ACTIVE_SILVER", "COOLING"] } },
          {
            state: "INVALIDATED",
            invalidatedAt: { gte: invalidatedSince },
          },
        ],
      },
      orderBy: [{ lastEvaluatedAt: "asc" }],
      take: limit,
    });
    return rows.map((r) => ({
      id: r.id,
      chain: r.chain,
      tokenAddress: r.tokenAddress,
      tokenAddressNormalized: r.tokenAddressNormalized,
      symbol: r.symbol,
      name: r.name,
      imageUrl: r.imageUrl,
      platform: r.platform,
      url: r.url,
      state: r.state,
      tier: r.tier,
      triggeredTier: r.triggeredTier,
      liquidityUsd: r.liquidityUsd,
      triggeredAt: r.triggeredAt,
      triggerPriceUsd: r.triggerPriceUsd,
      peakPriceSinceTrigger: r.peakPriceSinceTrigger,
      troughPriceSinceTrigger: r.troughPriceSinceTrigger,
      invalidatedAt: r.invalidatedAt,
      invalidatedPriceUsd: r.invalidatedPriceUsd,
      postInvalidationLowUsd: r.postInvalidationLowUsd,
      invalidationReason: r.invalidationReason,
      firstSeenAt: r.firstSeenAt,
      lastEvaluatedAt: r.lastEvaluatedAt,
    }));
  }

  async invalidateStaleSignals(
    ids: string[],
    now: Date,
    reason: string,
  ): Promise<number> {
    if (ids.length === 0) return 0;
    const res = await this.prisma.scannerSignal.updateMany({
      where: {
        id: { in: ids },
        state: { in: ["ACTIVE_PLATINUM", "ACTIVE_SILVER", "COOLING"] },
      },
      data: {
        state: "INVALIDATED",
        tier: "NONE",
        invalidatedAt: now,
        invalidationReason: reason,
        lastEvaluatedAt: now,
      },
    });
    return res.count;
  }

  async listSignals(chain: ScannerChain, limit = 80) {
    return this.prisma.scannerSignal.findMany({
      where: { chain },
      orderBy: [{ lastEvaluatedAt: "desc" }, { compositeScore: "desc" }],
      take: limit,
    });
  }

  async latestScanRun(chain: ScannerChain) {
    return this.prisma.scannerScanRun.findFirst({
      where: { chain },
      orderBy: { startedAt: "desc" },
    });
  }

  async findSignalById(id: string) {
    return this.prisma.scannerSignal.findUnique({ where: { id } });
  }

  async listSignalSnapshots(
    chain: string,
    tokenAddressNormalized: string,
    limit = 30,
  ) {
    return this.prisma.scannerSnapshot.findMany({
      where: { chain, tokenAddressNormalized },
      orderBy: { sampledAt: "desc" },
      take: limit,
    });
  }

  async pruneOldSnapshots(cutoff: Date): Promise<number> {
    const res = await this.prisma.scannerSnapshot.deleteMany({
      where: { sampledAt: { lt: cutoff } },
    });
    return res.count;
  }

  async pruneOldScanRuns(cutoff: Date): Promise<number> {
    const res = await this.prisma.scannerScanRun.deleteMany({
      where: { startedAt: { lt: cutoff } },
    });
    return res.count;
  }
}
