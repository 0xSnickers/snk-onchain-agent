import { Injectable } from "@nestjs/common";
import type {
  ScannerChain,
  ScannerSourceStatus,
} from "../../../../packages/contracts/src/scanner";
import { AppError } from "../../common/http";
import { AgentLaunchService } from "../market/agent-launch.service";
import { DexscreenerProvider } from "../market/dexscreener.provider";
import { GmgnProvider } from "../market/gmgn.provider";
import {
  normalizeScannerAddress,
  type FollowUpSignalSeed,
  type RawCandidateSample,
} from "./scanner.types";

export interface SmartWalletFlow {
  buys: number;
  sells: number;
  netUsd: number;
}

export interface FeedCollectionResult {
  samples: RawCandidateSample[];
  sources: ScannerSourceStatus[];
}

function errorSummary(err: unknown): { code: string; message: string } {
  if (err instanceof AppError) {
    return { code: err.code, message: err.message };
  }
  return {
    code: "UPSTREAM_UNAVAILABLE",
    message: err instanceof Error ? err.message.slice(0, 140) : "Upstream failed",
  };
}

@Injectable()
export class ScannerFeedProvider {
  constructor(
    private readonly gmgn: GmgnProvider,
    private readonly dex: DexscreenerProvider,
    private readonly launches: AgentLaunchService,
  ) {}

  async collect(
    chain: ScannerChain,
    smartFlows: Map<string, SmartWalletFlow>,
    now: Date,
  ): Promise<FeedCollectionResult> {
    const sources: ScannerSourceStatus[] = [];
    const byToken = new Map<string, RawCandidateSample>();

    const attachFlow = (norm: string): SmartWalletFlow =>
      smartFlows.get(norm) ?? { buys: 0, sells: 0, netUsd: 0 };

    // 1. Primary source: GMGN 1h trending feed (whitelisted CLI)
    let gmgnOk = false;
    try {
      const feed = await this.gmgn.trendingScanFeed(chain);
      gmgnOk = true;
      for (const item of feed.items) {
        const norm = normalizeScannerAddress(chain, item.address);
        if (byToken.has(norm)) continue;
        const flow = attachFlow(norm);
        byToken.set(norm, {
          chain,
          tokenAddress: item.address,
          tokenAddressNormalized: norm,
          symbol: item.symbol,
          name: item.name,
          imageUrl: item.imageUrl,
          platform: item.platform,
          url: item.url,
          source: feed.source,
          priceUsd: item.priceUsd,
          liquidityUsd: item.liquidityUsd,
          marketCapUsd: item.marketCapUsd,
          volume1hUsd: item.volume1hUsd,
          volume24hUsd: null,
          change1hPercent: item.change1hPercent,
          holders: item.holders !== null ? Math.round(item.holders) : null,
          buys1h: item.buys1h !== null ? Math.round(item.buys1h) : null,
          sells1h: item.sells1h !== null ? Math.round(item.sells1h) : null,
          smartWalletBuys: flow.buys,
          smartWalletSells: flow.sells,
          smartWalletNetUsd: flow.netUsd,
          top10HolderPercent: item.top10HolderPercent,
          isHoneypot: item.isHoneypot,
          renounced: item.renounced,
          renouncedFreeze: item.renouncedFreeze,
          bundlerRatePercent: item.bundlerRatePercent,
          ratTraderPercent: item.ratTraderPercent,
          devHoldPercent: item.devHoldPercent,
          sellTaxPercent: item.sellTaxPercent,
          poolBurnedRatio: item.poolBurnedRatio,
          launchpadProgress: null,
          rankPosition: item.rankPosition,
          tokenCreatedAt: item.tokenCreatedAt,
          sampledAt: now,
        });
      }
      sources.push({
        source: "GMGN_TRENDING",
        ok: true,
        count: feed.items.length,
        errorCode: null,
        message: null,
      });
    } catch (err) {
      const e = errorSummary(err);
      sources.push({
        source: "GMGN_TRENDING",
        ok: false,
        count: 0,
        errorCode: e.code,
        message: e.message,
      });
    }

    // 2. Public REST source: DexScreener top boosted pairs (adds fresh candidates or fallback if GMGN fails)
    try {
      const dexFeed = await this.dex.topBoostedScanFeed(chain);
      let added = 0;
      for (const item of dexFeed.items) {
        const norm = normalizeScannerAddress(chain, item.address);
        if (byToken.has(norm)) continue;
        added++;
        const flow = attachFlow(norm);
        byToken.set(norm, {
          chain,
          tokenAddress: item.address,
          tokenAddressNormalized: norm,
          symbol: item.symbol,
          name: item.name,
          imageUrl: item.imageUrl,
          platform: item.platform,
          url: item.url,
          source: dexFeed.source,
          priceUsd: item.priceUsd,
          liquidityUsd: item.liquidityUsd,
          marketCapUsd: item.marketCapUsd,
          volume1hUsd: item.volume1hUsd,
          volume24hUsd: item.volume24hUsd,
          change1hPercent: item.change1hPercent,
          holders: null,
          buys1h: item.buys1h !== null ? Math.round(item.buys1h) : null,
          sells1h: item.sells1h !== null ? Math.round(item.sells1h) : null,
          smartWalletBuys: flow.buys,
          smartWalletSells: flow.sells,
          smartWalletNetUsd: flow.netUsd,
          top10HolderPercent: null,
          isHoneypot: null,
          renounced: null,
          poolBurnedRatio: null,
          launchpadProgress: null,
          rankPosition: item.rankPosition,
          tokenCreatedAt: item.tokenCreatedAt,
          sampledAt: now,
        });
      }
      sources.push({
        source: "DEXSCREENER_BOOSTS",
        ok: true,
        count: gmgnOk ? added : dexFeed.items.length,
        errorCode: null,
        message: null,
      });
    } catch (err) {
      const e = errorSummary(err);
      sources.push({
        source: "DEXSCREENER_BOOSTS",
        ok: false,
        count: 0,
        errorCode: e.code,
        message: e.message,
      });
    }

    // 3. BSC Agent launchpads for LAUNCHPAD_PRE lifecycle coverage
    if (chain === "bsc") {
      try {
        const launchMarket = await this.launches.list();
        let added = 0;
        for (const token of launchMarket.tokens.slice(0, 20)) {
          if (!token.address) continue;
          const norm = normalizeScannerAddress("bsc", token.address);
          if (byToken.has(norm)) continue;
          added++;
          const flow = attachFlow(norm);
          byToken.set(norm, {
            chain: "bsc",
            tokenAddress: token.address,
            tokenAddressNormalized: norm,
            symbol: token.symbol || "",
            name: token.name || "",
            imageUrl: token.imageUrl ?? null,
            platform: token.source,
            url: token.url,
            source: "AGENT_LAUNCHPADS",
            priceUsd: token.priceUsd ? Number(token.priceUsd) : null,
            liquidityUsd: token.liquidityUsd ?? null,
            marketCapUsd: token.marketCapUsd ?? null,
            volume1hUsd: token.volumeUsd ?? null,
            volume24hUsd: token.volumeUsd ?? null,
            change1hPercent: token.changePercent ?? null,
            holders: token.holders ?? null,
            buys1h: null,
            sells1h: null,
            smartWalletBuys: flow.buys,
            smartWalletSells: flow.sells,
            smartWalletNetUsd: flow.netUsd,
            top10HolderPercent: null,
            isHoneypot: null,
            renounced: null,
            poolBurnedRatio: null,
            launchpadProgress:
              token.stage === "MIGRATED" ? 100 : (token.progress ?? null),
            rankPosition: null,
            tokenCreatedAt: null,
            sampledAt: now,
          });
        }
        sources.push({
          source: "AGENT_LAUNCHPADS",
          ok: true,
          count: added,
          errorCode: null,
          message: null,
        });
      } catch (err) {
        const e = errorSummary(err);
        sources.push({
          source: "AGENT_LAUNCHPADS",
          ok: false,
          count: 0,
          errorCode: e.code,
          message: e.message,
        });
      }
    }

    return {
      samples: [...byToken.values()],
      sources,
    };
  }

  async collectFollowUp(
    chain: ScannerChain,
    seeds: FollowUpSignalSeed[],
    smartFlows: Map<string, SmartWalletFlow>,
    now: Date,
  ): Promise<{ samples: RawCandidateSample[]; source: ScannerSourceStatus }> {
    if (seeds.length === 0) {
      return {
        samples: [],
        source: {
          source: "DEXSCREENER_FOLLOWUP",
          ok: true,
          count: 0,
          errorCode: null,
          message: null,
        },
      };
    }
    const seedByNorm = new Map(
      seeds.map((seed) => [seed.tokenAddressNormalized, seed]),
    );
    try {
      const feed = await this.dex.tokensScanFeed(
        chain,
        seeds.map((seed) => seed.tokenAddress),
      );
      const samples: RawCandidateSample[] = feed.items.map((item) => {
        const norm = normalizeScannerAddress(chain, item.address);
        const seed = seedByNorm.get(norm);
        const flow = smartFlows.get(norm) ?? { buys: 0, sells: 0, netUsd: 0 };
        return {
          chain,
          tokenAddress: seed?.tokenAddress ?? item.address,
          tokenAddressNormalized: norm,
          symbol: item.symbol || seed?.symbol || "",
          name: item.name || seed?.name || "",
          imageUrl: item.imageUrl ?? seed?.imageUrl ?? null,
          platform: item.platform ?? seed?.platform ?? null,
          url: item.url || seed?.url || "",
          source: feed.source,
          priceUsd: item.priceUsd,
          liquidityUsd: item.liquidityUsd,
          marketCapUsd: item.marketCapUsd,
          volume1hUsd: item.volume1hUsd,
          volume24hUsd: item.volume24hUsd,
          change1hPercent: item.change1hPercent,
          holders: null,
          buys1h: item.buys1h !== null ? Math.round(item.buys1h) : null,
          sells1h: item.sells1h !== null ? Math.round(item.sells1h) : null,
          smartWalletBuys: flow.buys,
          smartWalletSells: flow.sells,
          smartWalletNetUsd: flow.netUsd,
          top10HolderPercent: null,
          isHoneypot: null,
          renounced: null,
          poolBurnedRatio: null,
          launchpadProgress: null,
          rankPosition: null,
          tokenCreatedAt: item.tokenCreatedAt,
          sampledAt: now,
        };
      });
      return {
        samples,
        source: {
          source: "DEXSCREENER_FOLLOWUP",
          ok: true,
          count: samples.length,
          errorCode: null,
          message: null,
        },
      };
    } catch (err) {
      const e = errorSummary(err);
      return {
        samples: [],
        source: {
          source: "DEXSCREENER_FOLLOWUP",
          ok: false,
          count: 0,
          errorCode: e.code,
          message: e.message,
        },
      };
    }
  }
}
