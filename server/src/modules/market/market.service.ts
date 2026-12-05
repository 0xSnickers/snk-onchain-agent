import { Injectable, Logger, Optional } from "@nestjs/common";
import { AppError } from "../../common/http";
import { DexscreenerProvider } from "./dexscreener.provider";
import { GeckoTerminalProvider } from "./geckoterminal.provider";
import { GmgnProvider } from "./gmgn.provider";

export type KlineSourceParam = "GMGN" | "GECKOTERMINAL";

const CACHE_BUCKET_SECONDS: Record<string, number> = {
  "30s": 300,
  "1m": 300,
  "5m": 900,
  "15m": 3600,
  "1h": 14400,
  "4h": 43200,
  "1d": 86400,
};

const FALLBACK_ELIGIBLE_CODES = new Set([
  "GMGN_RATE_LIMITED",
  "GMGN_TIMEOUT",
  "GMGN_UNAVAILABLE",
  "GMGN_NOT_CONFIGURED",
]);

interface CacheEntry {
  expires: number;
  staleUntil: number;
  data: unknown;
}

export function alignHistoricalWindow(
  resolution: string,
  from?: number,
  to?: number,
): { from?: number; to?: number } {
  const bucket = CACHE_BUCKET_SECONDS[resolution] ?? 300;
  const alignedFrom =
    from !== undefined ? Math.floor(from / bucket) * bucket : undefined;
  const alignedTo =
    to !== undefined ? Math.floor(to / bucket) * bucket : undefined;
  if (
    alignedFrom !== undefined &&
    alignedTo !== undefined &&
    alignedFrom >= alignedTo
  ) {
    return { from, to };
  }
  return { from: alignedFrom, to: alignedTo };
}

@Injectable()
export class MarketService {
  private readonly logger = new Logger(MarketService.name);
  private cache = new Map<string, CacheEntry>();
  private pending = new Map<string, Promise<unknown>>();

  constructor(
    private readonly dex: DexscreenerProvider,
    private readonly gmgn: GmgnProvider,
    @Optional() private readonly gecko?: GeckoTerminalProvider,
  ) {}

  search(q: string, chain: string) {
    return this.dex.search(q, chain);
  }

  trending(chain: string) {
    return this.cached(`rank:${chain}`, 60_000, 120_000, () =>
      this.gmgn.trending(chain),
    );
  }

  async kline(
    chain: string,
    address: string,
    resolution: string,
    fromRaw?: string,
    toRaw?: string,
    pinnedSource?: KlineSourceParam,
  ) {
    const from = fromRaw ? Number(fromRaw) : undefined;
    const to = toRaw ? Number(toRaw) : undefined;
    if (
      (from !== undefined && !Number.isSafeInteger(from)) ||
      (to !== undefined && !Number.isSafeInteger(to)) ||
      (from !== undefined && to !== undefined && from >= to)
    ) {
      throw new AppError(
        "INVALID_KLINE_RANGE",
        "from timestamp must be earlier than to timestamp",
        400,
      );
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const isHistorical = to !== undefined && to < nowSec - 120;
    const ttl = isHistorical ? 300_000 : 12_000;
    const staleGrace = isHistorical ? 900_000 : 60_000;
    const aligned = isHistorical
      ? alignHistoricalWindow(resolution, from, to)
      : { from, to };
    // Solana addresses are case-sensitive. Isolate cache keys per source so
    // fallback data never overwrites or pollutes GMGN's series cache.
    const suffix = `${chain}:${address}:${resolution}:${aligned.from ?? ""}:${aligned.to ?? "latest"}`;
    const gmgnKey = `kline:GMGN:${suffix}`;
    const geckoKey = `kline:GECKOTERMINAL:${suffix}`;

    // 1. Pinned source (backfill or live polling on an already-opened chart):
    //    strictly stay on that same source so we NEVER mix two providers in one chart.
    if (pinnedSource === "GMGN") {
      return this.cached(gmgnKey, ttl, staleGrace, () =>
        this.gmgn.kline(chain, address, resolution, aligned),
      );
    }
    if (pinnedSource === "GECKOTERMINAL") {
      return this.loadPureGecko(geckoKey, ttl, staleGrace, chain, address, resolution, aligned);
    }

    // 2. Default (initial chart load): GMGN primary for complete bonding-curve + DEX continuity.
    //    If GMGN is currently rate-limited or fails and has no fresh/stale cache,
    //    serve a clean 100% pure GeckoTerminal series without mixing candles.
    const gmgnCached = this.peekFreshOrStale(gmgnKey);
    if (gmgnCached?.fresh) return gmgnCached.data;

    if (!this.gmgn.isRateLimited?.()) {
      try {
        return await this.cached(gmgnKey, ttl, staleGrace, () =>
          this.gmgn.kline(chain, address, resolution, aligned),
        );
      } catch (gmgnError) {
        const code = gmgnError instanceof AppError ? gmgnError.code : "";
        if (!FALLBACK_ELIGIBLE_CODES.has(code)) throw gmgnError;
        return this.fallbackToGeckoOrThrow(
          geckoKey,
          ttl,
          staleGrace,
          chain,
          address,
          resolution,
          aligned,
          gmgnError,
        );
      }
    }

    // GMGN is in rate-limit cooldown: prefer GMGN stale cache if still valid to preserve continuity.
    if (gmgnCached?.staleData) return gmgnCached.staleData;

    const rateErr = new AppError(
      "GMGN_RATE_LIMITED",
      "GMGN rate limited; fallback unavailable",
      429,
    );
    return this.fallbackToGeckoOrThrow(
      geckoKey,
      ttl,
      staleGrace,
      chain,
      address,
      resolution,
      aligned,
      rateErr,
    );
  }

  private async fallbackToGeckoOrThrow(
    geckoKey: string,
    ttl: number,
    staleGrace: number,
    chain: string,
    address: string,
    resolution: string,
    range: { from?: number; to?: number },
    originalError: unknown,
  ) {
    if (!this.gecko?.supportsResolution(resolution) || this.gecko.isRateLimited()) {
      throw originalError;
    }
    const code = originalError instanceof AppError ? originalError.code : "GMGN_ERROR";
    this.logger.warn(`KLINE_GMGN_FALLBACK_TO_GECKO: ${chain} ${resolution} (${code})`);
    try {
      const res = await this.loadPureGecko(
        geckoKey,
        ttl,
        staleGrace,
        chain,
        address,
        resolution,
        range,
      );
      if (res) return res;
    } catch {
      // Fall through to report the original GMGN error cleanly.
    }
    throw originalError;
  }

  private loadPureGecko(
    key: string,
    ttl: number,
    staleGrace: number,
    chain: string,
    address: string,
    resolution: string,
    range: { from?: number; to?: number },
  ) {
    if (!this.gecko?.supportsResolution(resolution)) {
      throw new AppError(
        "GECKO_UNSUPPORTED_RESOLUTION",
        "GeckoTerminal does not support this resolution",
        400,
      );
    }
    return this.cached(key, ttl, staleGrace, async () => {
      const result = await this.gecko!.kline(chain, address, resolution, range);
      if (!result || result.candles.length === 0) {
        throw new AppError(
          "GECKO_NO_POOL",
          "No GeckoTerminal DEX pool data available for this token",
          404,
        );
      }
      return result;
    });
  }

  private peekFreshOrStale(key: string): {
    fresh: boolean;
    data?: unknown;
    staleData?: unknown;
  } | null {
    const hit = this.cache.get(key);
    if (!hit) return null;
    const now = Date.now();
    if (hit.expires > now) return { fresh: true, data: hit.data };
    if (hit.staleUntil > now && hit.data && typeof hit.data === "object") {
      return {
        fresh: false,
        staleData: { ...(hit.data as Record<string, unknown>), stale: true },
      };
    }
    return null;
  }

  private async cached(
    key: string,
    ttl: number,
    staleGrace: number,
    load: () => Promise<unknown>,
  ) {
    const now = Date.now();
    const hit = this.cache.get(key);
    if (hit && hit.expires > now) return hit.data;
    if (this.pending.has(key)) return this.pending.get(key);

    const task = load()
      .then((data) => {
        if (this.cache.size >= 250) {
          this.cache.delete(this.cache.keys().next().value!);
        }
        const savedAt = Date.now();
        this.cache.set(key, {
          expires: savedAt + ttl,
          staleUntil: savedAt + ttl + staleGrace,
          data,
        });
        return data;
      })
      .catch((error) => {
        if (hit && hit.staleUntil > Date.now() && hit.data && typeof hit.data === "object") {
          this.logger.warn(`MARKET_SERVING_STALE_CACHE: ${key.split(":").slice(0, 2).join(":")}`);
          return { ...(hit.data as Record<string, unknown>), stale: true };
        }
        throw error;
      })
      .finally(() => this.pending.delete(key));

    this.pending.set(key, task);
    return task;
  }
}
