import { Injectable } from "@nestjs/common";
import { NetworkService } from "../../common/network.service";
import { AppError } from "../../common/http";
import { imageUrl } from "../../common/image-url";
interface Pair {
  info?: { imageUrl?: string };
  chainId: string;
  dexId: string;
  pairAddress: string;
  pairCreatedAt?: number;
  url: string;
  baseToken: { symbol: string; name: string; address: string };
  quoteToken: { symbol: string };
  priceUsd?: string;
  fdv?: number;
  marketCap?: number;
  volume?: { m5?: number; h1?: number; h24?: number };
  txns?: {
    m5?: { buys?: number; sells?: number };
    h1?: { buys?: number; sells?: number };
  };
  liquidity?: { usd?: number };
  priceChange?: { m5?: number; h1?: number; h24?: number };
}
interface BoostItem {
  chainId?: string;
  tokenAddress?: string;
}
const BOOSTS_CACHE_TTL_MS = 45_000;
const TOKENS_SCAN_CACHE_TTL_MS = 25_000;
const RETRY_DELAY_MS = process.env.NODE_ENV === "test" ? 0 : 500;

const waitMs = (ms: number) =>
  ms <= 0
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        timer.unref?.();
      });

@Injectable()
export class DexscreenerProvider {
  constructor(private readonly network: NetworkService) {}
  private cache = new Map<string, { expires: number; data: unknown }>();
  private tokensInflight = new Map<string, Promise<unknown>>();
  private boostsInflight: Promise<BoostItem[]> | null = null;

  private async fetchJsonWithRetry<T>(url: string): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await this.network.json<T>(url);
      } catch (err) {
        lastError = err;
        const retryable =
          err instanceof AppError && err.code === "UPSTREAM_UNAVAILABLE";
        if (!retryable || attempt >= 1) throw err;
        await waitMs(RETRY_DELAY_MS);
      }
    }
    throw lastError;
  }

  private async fetchRawBoosts(): Promise<BoostItem[]> {
    const rawKey = "boosts:raw";
    const cached = this.cache.get(rawKey);
    if (cached && cached.expires > Date.now()) {
      return cached.data as BoostItem[];
    }
    if (this.boostsInflight) return this.boostsInflight;
    const req = this.fetchJsonWithRetry<BoostItem[]>(
      "https://api.dexscreener.com/token-boosts/top/v1",
    )
      .then((boosts) => {
        if (!Array.isArray(boosts)) {
          throw new AppError(
            "MARKET_INVALID_RESPONSE",
            "DEX Screener boosts response invalid",
          );
        }
        if (this.cache.size >= 100) this.cache.clear();
        this.cache.set(rawKey, {
          expires: Date.now() + BOOSTS_CACHE_TTL_MS,
          data: boosts,
        });
        return boosts;
      })
      .finally(() => {
        if (this.boostsInflight === req) this.boostsInflight = null;
      });
    this.boostsInflight = req;
    return req;
  }
  async search(q: string, chain: string) {
    const key = `${chain}:${q}`;
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.data;
    try {
      const payload = await this.network.json<{ pairs?: Pair[] }>(
        `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`,
      );
      if (!Array.isArray(payload.pairs))
        throw new AppError(
          "MARKET_INVALID_RESPONSE",
          "DEX Screener returned invalid pairs",
        );
      const pairs = (payload.pairs || [])
        .filter((p) => p.chainId === chain)
        .sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))
        .slice(0, 15)
        .map((p) => ({
          chainId: p.chainId,
          dex: p.dexId,
          pairAddress: p.pairAddress,
          symbol: p.baseToken.symbol,
          name: p.baseToken.name,
          imageUrl: imageUrl(p.info?.imageUrl),
          tokenAddress: p.baseToken.address,
          quote: p.quoteToken.symbol,
          priceUsd: p.priceUsd ?? null,
          volume24h: p.volume?.h24 ?? null,
          liquidityUsd: p.liquidity?.usd ?? null,
          change24h: p.priceChange?.h24 ?? null,
          url: `https://dexscreener.com/${encodeURIComponent(p.chainId)}/${encodeURIComponent(p.pairAddress)}`,
        }));
      const data = {
        source: "DEX Screener",
        fetchedAt: new Date().toISOString(),
        query: q,
        chain,
        pairs,
      };
      if (this.cache.size >= 100) this.cache.clear();
      this.cache.set(key, { expires: Date.now() + 60000, data });
      return data;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        "MARKET_UNAVAILABLE",
        "DEX Screener request failed or timed out",
      );
    }
  }

  async topBoostedScanFeed(chain: string) {
    const key = `boosts:${chain}`;
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) {
      return cached.data as {
        source: "DEXSCREENER_BOOSTS";
        chain: string;
        fetchedAt: string;
        items: Array<{
          chain: string;
          address: string;
          symbol: string;
          name: string;
          imageUrl: string | null;
          priceUsd: number | null;
          change1hPercent: number | null;
          volume1hUsd: number | null;
          volume24hUsd: number | null;
          liquidityUsd: number | null;
          marketCapUsd: number | null;
          buys1h: number | null;
          sells1h: number | null;
          platform: string | null;
          rankPosition: number;
          tokenCreatedAt: Date | null;
          url: string;
        }>;
      };
    }
    try {
      const boosts = await this.fetchRawBoosts();
      const seen = new Set<string>();
      const addresses: string[] = [];
      for (const item of boosts) {
        if (item.chainId !== chain || !item.tokenAddress) continue;
        const norm =
          chain === "bsc" ? item.tokenAddress.toLowerCase() : item.tokenAddress;
        if (seen.has(norm)) continue;
        seen.add(norm);
        addresses.push(item.tokenAddress);
        if (addresses.length >= 20) break;
      }
      if (addresses.length === 0) {
        const emptyData = {
          source: "DEXSCREENER_BOOSTS" as const,
          chain,
          fetchedAt: new Date().toISOString(),
          items: [],
        };
        this.cache.set(key, {
          expires: Date.now() + BOOSTS_CACHE_TTL_MS,
          data: emptyData,
        });
        return emptyData;
      }
      const joinedAddresses = addresses.map((a) => encodeURIComponent(a)).join(",");
      const pairs = await this.fetchJsonWithRetry<Pair[]>(
        `https://api.dexscreener.com/tokens/v1/${encodeURIComponent(chain)}/${joinedAddresses}`,
      );
      const bestByToken = new Map<string, Pair>();
      for (const pair of Array.isArray(pairs) ? pairs : []) {
        if (pair.chainId !== chain || !pair.baseToken?.address) continue;
        const norm =
          chain === "bsc"
            ? pair.baseToken.address.toLowerCase()
            : pair.baseToken.address;
        const current = bestByToken.get(norm);
        if (
          !current ||
          (pair.liquidity?.usd ?? 0) > (current.liquidity?.usd ?? 0)
        ) {
          bestByToken.set(norm, pair);
        }
      }
      const items = addresses
        .map((addr, idx) => {
          const norm = chain === "bsc" ? addr.toLowerCase() : addr;
          const p = bestByToken.get(norm);
          if (!p) return null;
          const priceNum =
            p.priceUsd !== undefined && Number.isFinite(Number(p.priceUsd))
              ? Number(p.priceUsd)
              : null;
          return {
            chain,
            address: p.baseToken.address,
            symbol: p.baseToken.symbol || "",
            name: p.baseToken.name || "",
            imageUrl: imageUrl(p.info?.imageUrl),
            priceUsd: priceNum,
            change1hPercent:
              typeof p.priceChange?.h1 === "number" ? p.priceChange.h1 : null,
            volume1hUsd:
              typeof p.volume?.h1 === "number" ? p.volume.h1 : null,
            volume24hUsd:
              typeof p.volume?.h24 === "number" ? p.volume.h24 : null,
            liquidityUsd:
              typeof p.liquidity?.usd === "number" ? p.liquidity.usd : null,
            marketCapUsd:
              typeof p.marketCap === "number"
                ? p.marketCap
                : typeof p.fdv === "number"
                  ? p.fdv
                  : null,
            buys1h:
              typeof p.txns?.h1?.buys === "number" ? p.txns.h1.buys : null,
            sells1h:
              typeof p.txns?.h1?.sells === "number" ? p.txns.h1.sells : null,
            platform: p.dexId || null,
            rankPosition: idx + 1,
            tokenCreatedAt:
              typeof p.pairCreatedAt === "number" && p.pairCreatedAt > 0
                ? new Date(p.pairCreatedAt)
                : null,
            url: `https://dexscreener.com/${encodeURIComponent(p.chainId)}/${encodeURIComponent(p.pairAddress)}`,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      const data = {
        source: "DEXSCREENER_BOOSTS" as const,
        chain,
        fetchedAt: new Date().toISOString(),
        items,
      };
      if (this.cache.size >= 100) this.cache.clear();
      this.cache.set(key, { expires: Date.now() + 45000, data });
      return data;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        "MARKET_UNAVAILABLE",
        "DEX Screener boosts request failed or timed out",
      );
    }
  }

  async tokensScanFeed(chain: string, addresses: string[]) {
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const addr of addresses) {
      if (!addr) continue;
      const norm = chain === "bsc" ? addr.toLowerCase() : addr;
      if (seen.has(norm)) continue;
      seen.add(norm);
      unique.push(addr);
      if (unique.length >= 30) break;
    }
    if (unique.length === 0) {
      return {
        source: "DEXSCREENER_FOLLOWUP" as const,
        chain,
        fetchedAt: new Date().toISOString(),
        items: [],
      };
    }
    const cacheKey = `tokens:${chain}:${unique
      .map((a) => (chain === "bsc" ? a.toLowerCase() : a))
      .sort()
      .join(",")}`;
    type TokensScanResult = {
      source: "DEXSCREENER_FOLLOWUP";
      chain: string;
      fetchedAt: string;
      items: Array<{
        chain: string;
        address: string;
        symbol: string;
        name: string;
        imageUrl: string | null;
        priceUsd: number | null;
        change1hPercent: number | null;
        volume1hUsd: number | null;
        volume24hUsd: number | null;
        liquidityUsd: number | null;
        marketCapUsd: number | null;
        buys1h: number | null;
        sells1h: number | null;
        platform: string | null;
        rankPosition: null;
        tokenCreatedAt: Date | null;
        url: string;
      }>;
    };
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
      return cached.data as TokensScanResult;
    }
    const inflight = this.tokensInflight.get(cacheKey);
    if (inflight) {
      return inflight as Promise<TokensScanResult>;
    }
    const task = (async (): Promise<TokensScanResult> => {
    try {
      const joinedAddresses = unique.map((a) => encodeURIComponent(a)).join(",");
      const pairs = await this.fetchJsonWithRetry<Pair[]>(
        `https://api.dexscreener.com/tokens/v1/${encodeURIComponent(chain)}/${joinedAddresses}`,
      );
      const bestByToken = new Map<string, Pair>();
      for (const pair of Array.isArray(pairs) ? pairs : []) {
        if (pair.chainId !== chain || !pair.baseToken?.address) continue;
        const norm =
          chain === "bsc"
            ? pair.baseToken.address.toLowerCase()
            : pair.baseToken.address;
        const current = bestByToken.get(norm);
        if (
          !current ||
          (pair.liquidity?.usd ?? 0) > (current.liquidity?.usd ?? 0)
        ) {
          bestByToken.set(norm, pair);
        }
      }
      const items = unique
        .map((addr) => {
          const norm = chain === "bsc" ? addr.toLowerCase() : addr;
          const p = bestByToken.get(norm);
          if (!p) return null;
          const priceNum =
            p.priceUsd !== undefined && Number.isFinite(Number(p.priceUsd))
              ? Number(p.priceUsd)
              : null;
          return {
            chain,
            address: p.baseToken.address,
            symbol: p.baseToken.symbol || "",
            name: p.baseToken.name || "",
            imageUrl: imageUrl(p.info?.imageUrl),
            priceUsd: priceNum,
            change1hPercent:
              typeof p.priceChange?.h1 === "number" ? p.priceChange.h1 : null,
            volume1hUsd:
              typeof p.volume?.h1 === "number" ? p.volume.h1 : null,
            volume24hUsd:
              typeof p.volume?.h24 === "number" ? p.volume.h24 : null,
            liquidityUsd:
              typeof p.liquidity?.usd === "number" ? p.liquidity.usd : null,
            marketCapUsd:
              typeof p.marketCap === "number"
                ? p.marketCap
                : typeof p.fdv === "number"
                  ? p.fdv
                  : null,
            buys1h:
              typeof p.txns?.h1?.buys === "number" ? p.txns.h1.buys : null,
            sells1h:
              typeof p.txns?.h1?.sells === "number" ? p.txns.h1.sells : null,
            platform: p.dexId || null,
            rankPosition: null,
            tokenCreatedAt:
              typeof p.pairCreatedAt === "number" && p.pairCreatedAt > 0
                ? new Date(p.pairCreatedAt)
                : null,
            url: `https://dexscreener.com/${encodeURIComponent(p.chainId)}/${encodeURIComponent(p.pairAddress)}`,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      const result: TokensScanResult = {
        source: "DEXSCREENER_FOLLOWUP",
        chain,
        fetchedAt: new Date().toISOString(),
        items,
      };
      if (this.cache.size >= 100) this.cache.clear();
      this.cache.set(cacheKey, {
        expires: Date.now() + TOKENS_SCAN_CACHE_TTL_MS,
        data: result,
      });
      return result;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        "MARKET_UNAVAILABLE",
        "DEX Screener follow-up request failed or timed out",
      );
    }
    })().finally(() => {
      if (this.tokensInflight.get(cacheKey) === task) {
        this.tokensInflight.delete(cacheKey);
      }
    });
    this.tokensInflight.set(cacheKey, task);
    return task;
  }
}
