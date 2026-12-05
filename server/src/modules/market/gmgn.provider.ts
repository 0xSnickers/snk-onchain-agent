import { Injectable } from "@nestjs/common";
import { execFile } from "node:child_process";
import { AppError } from "../../common/http";
import { validMarketAddress } from "./market.dto";
import { imageUrl } from "../../common/image-url";
type Row = Record<string, unknown>;
export const numberOrNull = (value: unknown): number | null => {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    typeof value === "boolean"
  )
    return null;
  return (typeof value === "number" || typeof value === "string") &&
    Number.isFinite(Number(value))
    ? Number(value)
    : null;
};
const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 160) : "");
const boolFlag = (v: unknown): boolean | null => {
  if (typeof v === "boolean") return v;
  if (v === 1 || v === "1" || v === "true") return true;
  if (v === 0 || v === "0" || v === "false") return false;
  return null;
};
const rateToPercent = (v: unknown): number | null => {
  const n = numberOrNull(v);
  if (n === null || n < 0) return null;
  return n <= 1 ? n * 100 : n;
};
const GMGN_MIN_SPACING_MS = 250;
const GMGN_RETRY_DELAYS_MS = [400, 1200];

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });

interface QueuedTask {
  args: string[];
  resolve: (value: Row) => void;
  reject: (reason?: unknown) => void;
}

@Injectable()
export class GmgnProvider {
  private highQueue: QueuedTask[] = [];
  private normalQueue: QueuedTask[] = [];
  private draining = false;
  private inflight = new Map<string, Promise<Row>>();
  private blockedUntil = 0;
  private lastCallAt = 0;

  isRateLimited(): boolean {
    return this.blockedUntil > Date.now();
  }

  private run(
    args: string[],
    priority: "high" | "normal" = "normal",
  ): Promise<Row> {
    const key = args.join("\0");
    const existing = this.inflight.get(key);
    if (existing) return existing;

    const task = new Promise<Row>((resolve, reject) => {
      const entry: QueuedTask = { args, resolve, reject };
      if (priority === "high") this.highQueue.push(entry);
      else this.normalQueue.push(entry);
      void this.drainQueue();
    }).finally(() => {
      if (this.inflight.get(key) === task) this.inflight.delete(key);
    });

    this.inflight.set(key, task);
    return task;
  }

  private async drainQueue(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.highQueue.length > 0 || this.normalQueue.length > 0) {
        const next = this.highQueue.shift() ?? this.normalQueue.shift()!;
        try {
          const result = await this.executeWithRetry(next.args);
          next.resolve(result);
        } catch (err) {
          next.reject(err);
        }
      }
    } finally {
      this.draining = false;
    }
  }

  private async executeWithRetry(args: string[]): Promise<Row> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= GMGN_RETRY_DELAYS_MS.length; attempt++) {
      const waitMs = GMGN_MIN_SPACING_MS - (Date.now() - this.lastCallAt);
      if (waitMs > 0) await sleep(waitMs);
      this.lastCallAt = Date.now();
      try {
        return await this.execute(args);
      } catch (err) {
        lastError = err;
        const code = err instanceof AppError ? err.code : "";
        if (
          code === "GMGN_NOT_CONFIGURED" ||
          code === "GMGN_RATE_LIMITED" ||
          attempt >= GMGN_RETRY_DELAYS_MS.length
        ) {
          throw err;
        }
        await sleep(GMGN_RETRY_DELAYS_MS[attempt]!);
      }
    }
    throw lastError;
  }

  private execute(args: string[]): Promise<Row> {
    if (this.blockedUntil > Date.now()) {
      const retrySec = Math.max(
        1,
        Math.ceil((this.blockedUntil - Date.now()) / 1000),
      );
      return Promise.reject(
        new AppError(
          "GMGN_RATE_LIMITED",
          `GMGN rate limited; retry in ${retrySec}s`,
          429,
        ),
      );
    }
    return new Promise((resolve, reject) => {
      execFile(
        process.env.GMGN_CLI_PATH || "gmgn-cli",
        [...args, "--raw"],
        {
          timeout: 18000,
          maxBuffer: 4 * 1024 * 1024,
          env: { ...process.env, GMGN_DEBUG: "" },
        },
        (error, stdout, stderr) => {
          // Never log raw CLI output, headers or credential configuration.
          if (error) {
            if (/429|RATE_LIMIT|Too Many Requests|quota exceeded/i.test(stderr)) {
              const reset = stderr.match(/resets at (.+?) \(~/)?.[1];
              const resetTime = reset ? Date.parse(reset) : NaN;
              this.blockedUntil = Math.max(
                Date.now() + 30000,
                Number.isFinite(resetTime)
                  ? resetTime + 1000
                  : Date.now() + 60000,
              );
              const retrySec = Math.max(
                1,
                Math.ceil((this.blockedUntil - Date.now()) / 1000),
              );
              return reject(
                new AppError(
                  "GMGN_RATE_LIMITED",
                  `GMGN rate limited; retry in ${retrySec}s`,
                  429,
                ),
              );
            }
            if (stderr.includes("GMGN_API_KEY is required")) {
              return reject(
                new AppError(
                  "GMGN_NOT_CONFIGURED",
                  "Configure GMGN_API_KEY locally for market data",
                  409,
                ),
              );
            }
            if (error.killed || /ETIMEDOUT|timed out/i.test(stderr)) {
              return reject(
                new AppError(
                  "GMGN_TIMEOUT",
                  "GMGN upstream timed out. Please retry shortly.",
                  504,
                ),
              );
            }
            return reject(
              new AppError(
                "GMGN_UNAVAILABLE",
                "GMGN request failed. Check CLI, network and API quota.",
                502,
              ),
            );
          }
          try {
            const r = JSON.parse(stdout) as Row;
            if (
              !r ||
              typeof r !== "object" ||
              (r.code !== undefined && r.code !== 0)
            )
              throw new Error();
            const data = r.code === 0 ? r.data : r;
            if (!data || typeof data !== "object" || Array.isArray(data))
              throw new Error();
            resolve(data as Row);
          } catch {
            reject(
              new AppError(
                "GMGN_INVALID_RESPONSE",
                "GMGN returned an unexpected response",
              ),
            );
          }
        },
      );
    });
  }
  async trending(chain: string) {
    const data = await this.run([
      "market",
      "trending",
      "--chain",
      chain === "solana" ? "sol" : "bsc",
      "--interval",
      "1h",
      "--limit",
      "20",
    ]);
    if (!Array.isArray(data.rank))
      throw new AppError("GMGN_INVALID_RESPONSE", "GMGN rank data is missing");
    const seen = new Set<string>();
    const tokens = (data.rank as Row[])
      .filter((r) => {
        const address = text(r.address);
        const id = chain === "bsc" ? address.toLowerCase() : address;
        if (
          !validMarketAddress(chain, address) ||
          seen.has(id) ||
          (r.chain && r.chain !== (chain === "solana" ? "sol" : chain))
        )
          return false;
        seen.add(id);
        return true;
      })
      .slice(0, 20)
      .map((r) => ({
        chain,
        address: text(r.address),
        symbol: text(r.symbol),
        name: text(r.name),
        imageUrl: imageUrl(r.logo),
        priceUsd: numberOrNull(r.price) === null ? null : String(r.price),
        changePercent: numberOrNull(r.price_change_percent1h),
        volumeUsd: numberOrNull(r.volume),
        liquidityUsd: numberOrNull(r.liquidity),
        marketCapUsd: numberOrNull(r.market_cap),
        holders: numberOrNull(r.holder_count),
        platform: text(r.launchpad_platform) || null,
        url: `https://gmgn.ai/${chain === "solana" ? "sol" : "bsc"}/token/${encodeURIComponent(text(r.address))}`,
      }));
    return {
      source: "GMGN",
      chain,
      interval: "1h",
      fetchedAt: new Date().toISOString(),
      tokens,
    };
  }
  async trendingScanFeed(chain: string) {
    const data = await this.run([
      "market",
      "trending",
      "--chain",
      chain === "solana" ? "sol" : "bsc",
      "--interval",
      "1h",
      "--limit",
      "30",
    ]);
    if (!Array.isArray(data.rank))
      throw new AppError("GMGN_INVALID_RESPONSE", "GMGN rank data is missing");
    const seen = new Set<string>();
    const items = (data.rank as Row[])
      .filter((r) => {
        const address = text(r.address);
        const id = chain === "bsc" ? address.toLowerCase() : address;
        if (
          !validMarketAddress(chain, address) ||
          seen.has(id) ||
          (r.chain && r.chain !== (chain === "solana" ? "sol" : chain))
        )
          return false;
        seen.add(id);
        return true;
      })
      .slice(0, 30)
      .map((r, index) => {
        const rawTop10 = numberOrNull(r.top_10_holder_rate);
        const top10HolderPercent =
          rawTop10 === null ? null : rawTop10 <= 1 ? rawTop10 * 100 : rawTop10;
        const rawBurn = numberOrNull(r.burn_ratio);
        const poolBurnedRatio =
          rawBurn === null ? null : rawBurn > 1 ? rawBurn / 100 : rawBurn;
        const rawOpen = numberOrNull(r.open_timestamp);
        const tokenCreatedAt =
          rawOpen !== null && rawOpen > 0
            ? new Date(rawOpen > 1e11 ? rawOpen : rawOpen * 1000)
            : null;
        const isHoneypot =
          boolFlag(r.is_honeypot) ?? boolFlag(r.honeypot);
        const renounced =
          chain === "solana"
            ? boolFlag(r.renounced_mint)
            : (boolFlag(r.is_renounced) ?? boolFlag(r.renounced));
        const renouncedFreeze =
          chain === "solana" ? boolFlag(r.renounced_freeze_account) : null;
        return {
          chain,
          address: text(r.address),
          symbol: text(r.symbol),
          name: text(r.name),
          imageUrl: imageUrl(r.logo),
          priceUsd: numberOrNull(r.price),
          change1hPercent: numberOrNull(r.price_change_percent1h),
          volume1hUsd: numberOrNull(r.volume),
          liquidityUsd: numberOrNull(r.liquidity),
          marketCapUsd: numberOrNull(r.market_cap),
          holders: numberOrNull(r.holder_count),
          buys1h: numberOrNull(r.buys),
          sells1h: numberOrNull(r.sells),
          top10HolderPercent,
          isHoneypot,
          renounced,
          renouncedFreeze,
          bundlerRatePercent: rateToPercent(r.bundler_rate),
          ratTraderPercent: rateToPercent(r.rat_trader_amount_rate),
          devHoldPercent: rateToPercent(r.dev_team_hold_rate),
          sellTaxPercent: rateToPercent(r.sell_tax),
          poolBurnedRatio,
          platform: text(r.launchpad_platform) || null,
          rankPosition: index + 1,
          tokenCreatedAt,
          url: `https://gmgn.ai/${chain === "solana" ? "sol" : "bsc"}/token/${encodeURIComponent(text(r.address))}`,
        };
      });
    return {
      source: "GMGN_TRENDING" as const,
      chain,
      fetchedAt: new Date().toISOString(),
      items,
    };
  }
  async kline(
    chain: string,
    address: string,
    resolution: string,
    range?: { from?: number; to?: number },
  ) {
    if (!validMarketAddress(chain, address))
      throw new AppError(
        "INVALID_MARKET_ADDRESS",
        "Token address does not match the selected chain",
        400,
      );
    const args = [
      "market",
      "kline",
      "--chain",
      chain === "solana" ? "sol" : "bsc",
      "--address",
      address,
      "--resolution",
      resolution,
    ];
    if (range?.from !== undefined) args.push("--from", String(range.from));
    if (range?.to !== undefined) args.push("--to", String(range.to));
    const data = await this.run(args, "high");
    if (!Array.isArray(data.list))
      throw new AppError(
        "GMGN_INVALID_RESPONSE",
        "GMGN candle data is missing",
      );
    const byTime = new Map<
      number,
      {
        time: number;
        open: number;
        high: number;
        low: number;
        close: number;
        volumeUsd: number | null;
      }
    >();
    for (const row of data.list as Row[]) {
      const rawTime = numberOrNull(row.time);
      const time =
        rawTime === null
          ? null
          : rawTime > 1e11
            ? Math.floor(rawTime / 1000)
            : rawTime;
      const open = numberOrNull(row.open),
        high = numberOrNull(row.high),
        low = numberOrNull(row.low),
        close = numberOrNull(row.close);
      if (
        time === null ||
        !Number.isInteger(time) ||
        time <= 0 ||
        time > 1e11 ||
        open === null ||
        high === null ||
        low === null ||
        close === null ||
        Math.min(open, high, low, close) <= 0 ||
        high < Math.max(open, close, low) ||
        low > Math.min(open, close, high)
      )
        throw new AppError(
          "GMGN_INVALID_RESPONSE",
          "GMGN returned invalid OHLC data",
        );
      const volume = numberOrNull(row.volume);
      byTime.set(time, {
        time,
        open,
        high,
        low,
        close,
        volumeUsd: volume !== null && volume >= 0 ? volume : null,
      });
    }
    return {
      source: "GMGN",
      chain,
      address,
      resolution,
      fetchedAt: new Date().toISOString(),
      candles: [...byTime.values()].sort((a, b) => a.time - b.time).slice(-500),
    };
  }
  async tokenMigration(chain: string, address: string) {
    if (!validMarketAddress(chain, address)) return null;
    try {
      const data = await this.run([
        "token",
        "info",
        "--chain",
        chain === "solana" ? "sol" : "bsc",
        "--address",
        address,
      ]);
      const rawMigrated = numberOrNull(data.migrated_timestamp);
      const migratedAt =
        rawMigrated !== null && rawMigrated > 0
          ? rawMigrated > 1e11
            ? Math.floor(rawMigrated / 1000)
            : Math.floor(rawMigrated)
          : null;
      const priceObj =
        data.price && typeof data.price === "object"
          ? (data.price as Row)
          : null;
      const priceNum = numberOrNull(priceObj?.price);
      const price1hNum = numberOrNull(priceObj?.price_1h);
      const change1hPercent =
        priceNum !== null && price1hNum !== null && price1hNum > 0
          ? ((priceNum - price1hNum) / price1hNum) * 100
          : null;
      const supply =
        numberOrNull(data.circulating_supply) ?? numberOrNull(data.total_supply);
      const platform = text(data.launchpad_platform) || null;
      return {
        migratedAt,
        migratedPool: text(data.migrated_pool) || null,
        launchpadPlatform: platform,
        migrationMarketCapUsd: numberOrNull(data.migration_market_cap),
        overview: {
          symbol: text(data.symbol) || null,
          name: text(data.name) || null,
          imageUrl: imageUrl(data.logo),
          platform,
          priceUsd: priceNum === null ? null : String(priceObj?.price),
          change1hPercent,
          volume1hUsd: numberOrNull(priceObj?.volume_1h),
          liquidityUsd: numberOrNull(data.liquidity),
          marketCapUsd:
            priceNum !== null && supply !== null && supply > 0
              ? priceNum * supply
              : null,
          holders: numberOrNull(data.holder_count),
          url: `https://gmgn.ai/${chain === "solana" ? "sol" : "bsc"}/token/${encodeURIComponent(address)}`,
        },
      };
    } catch {
      return null;
    }
  }
}
