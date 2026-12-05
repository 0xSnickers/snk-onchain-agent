import { Injectable } from "@nestjs/common";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { AppError } from "../../common/http";
import { NetworkService } from "../../common/network.service";
import type { CollectedEvent } from "./watch-adapter";
import { decimalAmount } from "./watch-adapter";
import { isVerifiedWatchSwap } from "./watch-swap-upgrade";

const BINANCE_VISION_KLINES = "https://data-api.binance.vision/api/v3/klines";
const SOLANA_WSOL = "So11111111111111111111111111111111111111112";
const SOLANA_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BSC_WBNB = "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c";
const BSC_USDC = "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d";
const BSC_FDUSD = "0xc5f0f7b66765f6c80f5ff732ef858d25a1462e4b";
const HIT_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 60 * 1000;
const MAX_CACHE = 2000;

interface CacheEntry {
  price: string | null;
  expiresAt: number;
}

function parseUnsignedDecimal(value: string): { int: bigint; scale: number } | null {
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  return { int: BigInt(whole + frac), scale: frac.length };
}

export function multiplyDecimals(a: string, b: string, outScale = 6): string | null {
  const pa = parseUnsignedDecimal(a),
    pb = parseUnsignedDecimal(b);
  if (!pa || !pb || pa.int === 0n || pb.int === 0n) return null;
  const prod = pa.int * pb.int;
  const totalScale = pa.scale + pb.scale;
  let scaled: bigint;
  if (totalScale >= outScale) {
    const divisor = 10n ** BigInt(totalScale - outScale);
    scaled = (prod + divisor / 2n) / divisor;
  } else {
    scaled = prod * 10n ** BigInt(outScale - totalScale);
  }
  if (scaled <= 0n) return null;
  return decimalAmount(scaled, outScale).replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}

function pairForAsset(chain: ActiveWatchChain, address: string | null | undefined): string | null {
  if (!address) return null;
  const norm = chain === "bsc" ? address.toLowerCase() : address;
  if (chain === "solana") {
    if (norm === "native" || norm === SOLANA_WSOL) return "SOLUSDT";
    if (norm === SOLANA_USDC) return "USDCUSDT";
    return null;
  }
  if (norm === "native" || norm === BSC_WBNB) return "BNBUSDT";
  if (norm === BSC_USDC) return "USDCUSDT";
  if (norm === BSC_FDUSD) return "FDUSDUSDT";
  return null;
}

/** Historical 1-minute spot kline USD estimator for verified swaps.
 * Uses immutable historical 1m candles matched to each event's exact blockTime
 * minute — never current spot price and never assumes 1 USDC == $1.
 * Upstream failures leave valueUsd null without clearing on-chain events.
 */
@Injectable()
export class WatchHistoricalPriceProvider {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<string | null>>();

  constructor(private readonly network: NetworkService) {}

  async enrich(chain: ActiveWatchChain, events: CollectedEvent[]): Promise<void> {
    const targets: { event: CollectedEvent; symbol: string; minuteMs: number; qty: string }[] = [];
    for (const e of events) {
      if (!isVerifiedWatchSwap(chain, e) || e.valueUsd) continue;
      const ms = e.blockTime instanceof Date ? e.blockTime.getTime() : Date.parse(String(e.blockTime));
      if (!Number.isFinite(ms) || ms <= 0) continue;
      const minuteMs = Math.floor(ms / 60000) * 60000;
      const quotePair = pairForAsset(chain, e.quoteTokenAddress);
      if (quotePair && e.quoteAmountUi) {
        targets.push({ event: e, symbol: quotePair, minuteMs, qty: e.quoteAmountUi });
        continue;
      }
      const basePair = pairForAsset(chain, e.tokenAddress);
      const baseQty = e.tradeAmountUi ?? e.amountUi?.replace(/^-/, "");
      if (basePair && baseQty) {
        targets.push({ event: e, symbol: basePair, minuteMs, qty: baseQty });
      }
    }
    if (!targets.length) return;

    const uniqueKeys = new Map<string, { symbol: string; minuteMs: number }>();
    for (const t of targets) {
      const k = `${t.symbol}:${t.minuteMs}`;
      if (!uniqueKeys.has(k)) uniqueKeys.set(k, { symbol: t.symbol, minuteMs: t.minuteMs });
    }

    const prices = new Map<string, string | null>();
    let rateLimited = false;
    for (const [k, req] of uniqueKeys) {
      if (rateLimited) break;
      const res = await this.minutePrice(req.symbol, req.minuteMs);
      if (res.rateLimited) {
        rateLimited = true;
        break;
      }
      prices.set(k, res.price);
    }

    for (const t of targets) {
      const unitUsd = prices.get(`${t.symbol}:${t.minuteMs}`);
      if (!unitUsd) continue;
      const usd = multiplyDecimals(t.qty, unitUsd, 6);
      if (usd) t.event.valueUsd = usd;
    }
  }

  private async minutePrice(
    symbol: string,
    minuteMs: number,
  ): Promise<{ price: string | null; rateLimited: boolean }> {
    const key = `${symbol}:${minuteMs}`;
    const now = Date.now();
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > now)
      return { price: cached.price, rateLimited: false };

    const pending = this.inFlight.get(key);
    if (pending) return { price: await pending, rateLimited: false };

    let rateLimited = false;
    const task = (async () => {
      try {
        const url = `${BINANCE_VISION_KLINES}?symbol=${symbol}&interval=1m&startTime=${minuteMs}&endTime=${minuteMs + 59999}&limit=1`;
        const rows = await this.network.json<unknown[]>(
          url,
          undefined,
          {},
          AbortSignal.timeout(4000),
        );
        const close =
          Array.isArray(rows) && Array.isArray(rows[0]) && typeof rows[0][4] === "string"
            ? rows[0][4].trim()
            : null;
        const valid = close && parseUnsignedDecimal(close)?.int ? close : null;
        this.remember(key, valid, valid ? HIT_TTL_MS : MISS_TTL_MS);
        return valid;
      } catch (error) {
        if (error instanceof AppError && error.code === "UPSTREAM_RATE_LIMITED")
          rateLimited = true;
        this.remember(key, null, MISS_TTL_MS);
        return null;
      } finally {
        this.inFlight.delete(key);
      }
    })();
    this.inFlight.set(key, task);
    const price = await task;
    return { price, rateLimited };
  }

  private remember(key: string, price: string | null, ttlMs: number) {
    if (this.cache.size >= MAX_CACHE && !this.cache.has(key)) {
      const first = this.cache.keys().next().value;
      if (first) this.cache.delete(first);
    }
    this.cache.set(key, { price, expiresAt: Date.now() + ttlMs });
  }
}
