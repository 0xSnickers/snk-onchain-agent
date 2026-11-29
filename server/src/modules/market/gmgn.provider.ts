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
const GMGN_MIN_SPACING_MS = 250;
const GMGN_RETRY_DELAYS_MS = [400, 1200];

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });

@Injectable()
export class GmgnProvider {
  private queue: Promise<void> = Promise.resolve();
  private inflight = new Map<string, Promise<Row>>();
  private blockedUntil = 0;
  private lastCallAt = 0;

  isRateLimited(): boolean {
    return this.blockedUntil > Date.now();
  }

  private run(args: string[]): Promise<Row> {
    const key = args.join("\0");
    const existing = this.inflight.get(key);
    if (existing) return existing;
    const task = this.queue
      .then(() => this.executeWithRetry(args))
      .finally(() => {
        if (this.inflight.get(key) === task) this.inflight.delete(key);
      });
    this.inflight.set(key, task);
    this.queue = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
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
    const data = await this.run(args);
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
