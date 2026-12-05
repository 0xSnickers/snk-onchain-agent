import { Injectable, Logger } from "@nestjs/common";
import { AppError } from "../../common/http";
import { validMarketAddress } from "./market.dto";

export interface GeckoCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number | null;
}

export interface GeckoKlineResult {
  source: "GECKOTERMINAL";
  chain: string;
  address: string;
  resolution: string;
  fetchedAt: string;
  candles: GeckoCandle[];
}

interface PoolMatch {
  poolAddress: string;
  tokenParam: "base" | "quote";
}

interface PoolEntry {
  attributes?: {
    address?: string;
    reserve_in_usd?: string | number | null;
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
  };
}

const RESOLUTION_MAP: Record<
  string,
  { timeframe: "minute" | "hour" | "day"; aggregate: number }
> = {
  "1m": { timeframe: "minute", aggregate: 1 },
  "5m": { timeframe: "minute", aggregate: 5 },
  "15m": { timeframe: "minute", aggregate: 15 },
  "1h": { timeframe: "hour", aggregate: 1 },
  "4h": { timeframe: "hour", aggregate: 4 },
  "1d": { timeframe: "day", aggregate: 1 },
};

const POOL_CACHE_HIT_TTL_MS = 10 * 60_000;
const POOL_CACHE_MISS_TTL_MS = 2 * 60_000;
const REQUEST_TIMEOUT_MS = 12_000;

@Injectable()
export class GeckoTerminalProvider {
  private readonly logger = new Logger(GeckoTerminalProvider.name);
  private poolCache = new Map<
    string,
    { expires: number; value: PoolMatch | null }
  >();
  private poolInflight = new Map<string, Promise<PoolMatch | null>>();
  private blockedUntil = 0;

  supportsResolution(resolution: string): boolean {
    return resolution in RESOLUTION_MAP;
  }

  isRateLimited(): boolean {
    return this.blockedUntil > Date.now();
  }

  private endpointConfig(): { baseUrl: string; headers: Record<string, string> } {
    const key = process.env.COINGECKO_API_KEY?.trim();
    if (key) {
      return {
        baseUrl: "https://api.coingecko.com/api/v3/onchain",
        headers: {
          accept: "application/json",
          "x-cg-demo-api-key": key,
        },
      };
    }
    return {
      baseUrl: "https://api.geckoterminal.com/api/v2",
      headers: { accept: "application/json" },
    };
  }

  private async fetchJson<T>(path: string): Promise<T> {
    if (this.isRateLimited()) {
      throw new AppError(
        "GECKO_RATE_LIMITED",
        "GeckoTerminal rate limited; cooling down",
        429,
      );
    }
    const { baseUrl, headers } = this.endpointConfig();
    const res = await fetch(`${baseUrl}${path}`, {
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const cooldownMs =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 120_000)
          : 45_000;
      this.blockedUntil = Date.now() + cooldownMs;
      throw new AppError(
        "GECKO_RATE_LIMITED",
        "GeckoTerminal rate limited",
        429,
      );
    }
    if (!res.ok) {
      throw new AppError(
        "GECKO_UNAVAILABLE",
        `GeckoTerminal request failed with HTTP ${res.status}`,
        502,
      );
    }
    return (await res.json()) as T;
  }

  private async resolvePool(
    chain: string,
    address: string,
  ): Promise<PoolMatch | null> {
    const net = chain === "solana" ? "solana" : "bsc";
    const key = `${net}:${chain === "bsc" ? address.toLowerCase() : address}`;
    const cached = this.poolCache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value;
    const existing = this.poolInflight.get(key);
    if (existing) return existing;

    const task = this.fetchJson<{ data?: PoolEntry[] }>(
      `/networks/${net}/tokens/${encodeURIComponent(address)}/pools?page=1`,
    )
      .then((payload) => {
        const pools = Array.isArray(payload?.data) ? payload.data : [];
        const match = pickBestPool(chain, address, pools);
        if (this.poolCache.size >= 300) {
          this.poolCache.delete(this.poolCache.keys().next().value!);
        }
        this.poolCache.set(key, {
          expires:
            Date.now() +
            (match ? POOL_CACHE_HIT_TTL_MS : POOL_CACHE_MISS_TTL_MS),
          value: match,
        });
        return match;
      })
      .finally(() => {
        this.poolInflight.delete(key);
      });

    this.poolInflight.set(key, task);
    return task;
  }

  async kline(
    chain: string,
    address: string,
    resolution: string,
    range?: { from?: number; to?: number },
  ): Promise<GeckoKlineResult | null> {
    if (!validMarketAddress(chain, address)) {
      throw new AppError(
        "INVALID_MARKET_ADDRESS",
        "Token address does not match the selected chain",
        400,
      );
    }
    const mapped = RESOLUTION_MAP[resolution];
    if (!mapped) return null;

    const pool = await this.resolvePool(chain, address);
    if (!pool) return null;

    const net = chain === "solana" ? "solana" : "bsc";
    const qs = new URLSearchParams({
      aggregate: String(mapped.aggregate),
      limit: "300",
      currency: "usd",
      token: pool.tokenParam,
    });
    if (range?.to !== undefined) {
      // GeckoTerminal's before_timestamp is inclusive; subtract 1s so strictly-earlier
      // historical chunks never bleed into post-migration candles at/after range.to.
      qs.set("before_timestamp", String(Math.max(1, Math.floor(range.to) - 1)));
    }

    const payload = await this.fetchJson<{
      data?: { attributes?: { ohlcv_list?: unknown[] } };
    }>(
      `/networks/${net}/pools/${encodeURIComponent(pool.poolAddress)}/ohlcv/${mapped.timeframe}?${qs.toString()}`,
    );

    const rawList = payload?.data?.attributes?.ohlcv_list;
    if (!Array.isArray(rawList)) {
      this.logger.warn(`GECKO_INVALID_OHLCV: ${net} ${resolution}`);
      return null;
    }

    const byTime = new Map<number, GeckoCandle>();
    for (const entry of rawList) {
      if (!Array.isArray(entry) || entry.length < 5) continue;
      const time = Number(entry[0]);
      const open = Number(entry[1]);
      const high = Number(entry[2]);
      const low = Number(entry[3]);
      const close = Number(entry[4]);
      const vol = entry.length >= 6 ? Number(entry[5]) : NaN;
      if (
        !Number.isInteger(time) ||
        time <= 0 ||
        !Number.isFinite(open) ||
        !Number.isFinite(high) ||
        !Number.isFinite(low) ||
        !Number.isFinite(close) ||
        Math.min(open, high, low, close) <= 0
      ) {
        continue;
      }
      if (range?.from !== undefined && time < range.from) continue;
      if (range?.to !== undefined && time >= range.to) continue;
      const safeHigh = Math.max(high, open, close, low);
      const safeLow = Math.min(low, open, close, high);
      byTime.set(time, {
        time,
        open,
        high: safeHigh,
        low: safeLow,
        close,
        volumeUsd: Number.isFinite(vol) && vol >= 0 ? vol : null,
      });
    }

    return {
      source: "GECKOTERMINAL",
      chain,
      address,
      resolution,
      fetchedAt: new Date().toISOString(),
      candles: [...byTime.values()].sort((a, b) => a.time - b.time).slice(-500),
    };
  }
}

export function pickBestPool(
  chain: string,
  address: string,
  pools: PoolEntry[],
): PoolMatch | null {
  const norm = (v: string) => (chain === "bsc" ? v.toLowerCase() : v);
  const target = norm(address);
  let best: (PoolMatch & { reserve: number }) | null = null;

  for (const pool of pools) {
    const poolAddress = pool.attributes?.address?.trim();
    if (!poolAddress) continue;
    const baseId = pool.relationships?.base_token?.data?.id ?? "";
    const quoteId = pool.relationships?.quote_token?.data?.id ?? "";
    const baseAddr = norm(baseId.split("_").slice(1).join("_"));
    const quoteAddr = norm(quoteId.split("_").slice(1).join("_"));

    let tokenParam: "base" | "quote" = "base";
    if (quoteAddr === target && baseAddr !== target) {
      tokenParam = "quote";
    }
    const reserve = Number(pool.attributes?.reserve_in_usd ?? 0);
    const safeReserve = Number.isFinite(reserve) && reserve > 0 ? reserve : 0;
    if (!best || safeReserve > best.reserve) {
      best = { poolAddress, tokenParam, reserve: safeReserve };
    }
  }

  return best
    ? { poolAddress: best.poolAddress, tokenParam: best.tokenParam }
    : null;
}
