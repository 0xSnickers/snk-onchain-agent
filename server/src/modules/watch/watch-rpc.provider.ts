import { Injectable } from "@nestjs/common";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { AppError } from "../../common/http";
import { NetworkService } from "../../common/network.service";
import {
  WatchRpcPool,
  isAlchemyUrl,
  maxBatchSizeForEndpoint,
  validateRpcUrl,
  validateWsUrl,
} from "./watch-rpc-pool";

const BATCH_CHUNK_SIZE = 8;
const MIN_REQUEST_SPACING_MS = 150;
const BATCH_SLICE_SPACING_MS = 350;
const RETRY_DELAYS_MS = [1200, 2800] as const;

export function watchFailure(code = "WATCH_RPC_ERROR") {
  const messages: Record<string, string> = {
    WATCH_RPC_UNSET: "RPC UNSET: configure this chain on the local server",
    WATCH_RPC_INVALID: "RPC must use HTTPS or HTTP loopback",
    WATCH_RPC_CHAIN_MISMATCH: "RPC is not connected to the expected mainnet",
    WATCH_RPC_RATE_LIMITED: "Chain RPC rate limited; collection will retry",
    WATCH_RPC_ERROR: "Chain RPC failed; collection will retry",
    WATCH_RPC_DATA_UNAVAILABLE:
      "Chain RPC transaction data unavailable; collection will retry",
    WATCH_STORAGE_ERROR:
      "Local collection storage failed; collection will retry",
  };
  return new AppError(
    code,
    messages[code] ?? messages.WATCH_RPC_ERROR,
    ["WATCH_RPC_UNSET", "WATCH_RPC_INVALID"].includes(code) ? 409 : 502,
  );
}

class UnsupportedMethodError extends Error {
  constructor() {
    super("WATCH_RPC_METHOD_UNSUPPORTED");
  }
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0 || process.env.NODE_ENV === "test") return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    t.unref();
  });
}

@Injectable()
export class WatchRpcProvider {
  private readonly pool = new WatchRpcPool();
  private readonly nextAllowedAt = new Map<ActiveWatchChain, number>();

  constructor(private readonly network: NetworkService) {}

  configuration(chain: ActiveWatchChain): string | null {
    const primary =
      process.env[chain === "bsc" ? "BSC_RPC_URL" : "SOLANA_RPC_URL"];
    if (!primary?.trim()) return "WATCH_RPC_UNSET";
    const primaryErr = validateRpcUrl(primary);
    if (primaryErr) return primaryErr;
    const fallbacks =
      process.env[
        chain === "bsc" ? "BSC_RPC_FALLBACK_URLS" : "SOLANA_RPC_FALLBACK_URLS"
      ];
    if (fallbacks?.trim()) {
      for (const raw of fallbacks.split(",")) {
        const trimmed = raw.trim();
        if (!trimmed) continue;
        const err = validateRpcUrl(trimmed);
        if (err) return err;
      }
    }
    return null;
  }

  supportsAlchemy(chain: ActiveWatchChain): boolean {
    if (this.configuration(chain)) return false;
    return this.configuredUrls(chain).some(isAlchemyUrl);
  }

  wsUrl(chain: ActiveWatchChain): string | null {
    const explicit =
      process.env[chain === "bsc" ? "BSC_RPC_WS_URL" : "SOLANA_RPC_WS_URL"];
    if (explicit?.trim()) {
      return validateWsUrl(explicit) === null ? explicit.trim() : null;
    }
    if (this.configuration(chain)) return null;
    const primary =
      process.env[chain === "bsc" ? "BSC_RPC_URL" : "SOLANA_RPC_URL"]!.trim();
    try {
      const url = new URL(primary);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      return url.toString();
    } catch {
      return null;
    }
  }

  private configuredUrls(chain: ActiveWatchChain): string[] {
    const primary =
      process.env[chain === "bsc" ? "BSC_RPC_URL" : "SOLANA_RPC_URL"]!.trim();
    const fallbacks = (
      process.env[
        chain === "bsc" ? "BSC_RPC_FALLBACK_URLS" : "SOLANA_RPC_FALLBACK_URLS"
      ] ?? ""
    )
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return [...new Set([primary, ...fallbacks])];
  }

  private async pace(chain: ActiveWatchChain, gapMs = MIN_REQUEST_SPACING_MS) {
    if (process.env.NODE_ENV === "test") return;
    const now = Date.now();
    const scheduled = this.nextAllowedAt.get(chain) ?? 0;
    const waitMs = Math.max(0, scheduled - now);
    this.nextAllowedAt.set(chain, Math.max(now, scheduled) + gapMs);
    if (waitMs > 0) await sleep(waitMs);
  }

  private mapError(error: unknown) {
    if (error instanceof AppError && error.code.startsWith("WATCH_"))
      return error;
    return watchFailure(
      error instanceof AppError && error.code === "UPSTREAM_RATE_LIMITED"
        ? "WATCH_RPC_RATE_LIMITED"
        : "WATCH_RPC_ERROR",
    );
  }

  private async executeWithFailover<R>(
    chain: ActiveWatchChain,
    method: string,
    alchemyOnly: boolean,
    gapMs: number,
    run: (url: string) => Promise<R>,
  ): Promise<R> {
    const problem = this.configuration(chain);
    if (problem) throw watchFailure(problem);
    const urls = this.pool.select(
      chain,
      this.configuredUrls(chain),
      method,
      alchemyOnly,
    );
    if (!urls.length) throw watchFailure("WATCH_RPC_UNSET");
    const maxAttempts =
      process.env.NODE_ENV === "test" ? 1 : RETRY_DELAYS_MS.length + 1;
    let lastError: AppError | null = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let sawRateLimit = false;
      for (const url of urls) {
        await this.pace(chain, gapMs);
        try {
          return await run(url);
        } catch (err) {
          if (err instanceof UnsupportedMethodError) {
            this.pool.markUnsupported(url, method);
            lastError ??= watchFailure("WATCH_RPC_ERROR");
            continue;
          }
          const mapped = this.mapError(err);
          lastError = mapped;
          if (mapped.code === "WATCH_RPC_RATE_LIMITED") {
            sawRateLimit = true;
            this.pool.markRateLimited(url);
            continue;
          }
          if (urls.length > 1 && url !== urls[urls.length - 1]) continue;
          throw mapped;
        }
      }
      if (!sawRateLimit || attempt >= maxAttempts - 1) break;
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
    throw lastError ?? watchFailure("WATCH_RPC_ERROR");
  }

  async read<T>(
    chain: ActiveWatchChain,
    method: string,
    params: unknown[],
    timeoutMs = 5000,
  ): Promise<T> {
    return this.executeWithFailover(
      chain,
      method,
      method.startsWith("alchemy_"),
      MIN_REQUEST_SPACING_MS,
      async (url) => {
        const reply = await this.network.json<{
          result?: T;
          error?: { code?: number };
        }>(
          url,
          { jsonrpc: "2.0", id: 1, method, params },
          {},
          AbortSignal.timeout(timeoutMs),
        );
        if (reply?.error) {
          const code = reply.error.code ?? 0;
          if ([-32002, -32601].includes(code))
            throw new UnsupportedMethodError();
          throw watchFailure(
            [-32005, 429].includes(code)
              ? "WATCH_RPC_RATE_LIMITED"
              : "WATCH_RPC_ERROR",
          );
        }
        if (!reply || reply.result === undefined) throw watchFailure();
        return reply.result;
      },
    );
  }

  private async sendBatchSlice<T>(
    url: string,
    slice: { method: string; params: unknown[] }[],
  ): Promise<T[]> {
    const replies = await this.network.json<
      { id?: number; result?: T; error?: { code?: number } }[]
    >(
      url,
      slice.map((c, idx) => ({
        jsonrpc: "2.0",
        id: idx,
        method: c.method,
        params: c.params,
      })),
      {},
      AbortSignal.timeout(10000),
    );
    if (!Array.isArray(replies) || replies.length !== slice.length)
      throw watchFailure();
    const byId = new Map<number, { result?: T; error?: { code?: number } }>();
    for (const r of replies) {
      if (typeof r?.id !== "number" || byId.has(r.id)) throw watchFailure();
      byId.set(r.id, r);
    }
    const resolved: T[] = [];
    for (let idx = 0; idx < slice.length; idx++) {
      const item = byId.get(idx);
      if (!item) throw watchFailure();
      if (item.error) {
        const code = item.error.code ?? 0;
        if ([-32002, -32601].includes(code)) throw new UnsupportedMethodError();
        throw watchFailure(
          [-32005, 429].includes(code)
            ? "WATCH_RPC_RATE_LIMITED"
            : "WATCH_RPC_ERROR",
        );
      }
      if (item.result === undefined) throw watchFailure();
      resolved.push(item.result);
    }
    return resolved;
  }

  async readBatch<T>(
    chain: ActiveWatchChain,
    calls: { method: string; params: unknown[] }[],
  ): Promise<T[]> {
    if (!calls.length) return [];
    if (calls.length === 1)
      return [await this.read<T>(chain, calls[0].method, calls[0].params)];
    const alchemyOnly = calls.some((c) => c.method.startsWith("alchemy_"));
    const primaryMethod = calls[0].method;
    const out: T[] = [];
    for (let offset = 0; offset < calls.length; offset += BATCH_CHUNK_SIZE) {
      const slice = calls.slice(offset, offset + BATCH_CHUNK_SIZE);
      const batchResult = await this.executeWithFailover(
        chain,
        primaryMethod,
        alchemyOnly,
        BATCH_SLICE_SPACING_MS,
        async (url) => {
          const limit = maxBatchSizeForEndpoint(url, BATCH_CHUNK_SIZE);
          if (slice.length <= limit) return this.sendBatchSlice<T>(url, slice);
          const merged: T[] = [];
          for (let sub = 0; sub < slice.length; sub += limit) {
            if (sub > 0) await this.pace(chain, BATCH_SLICE_SPACING_MS);
            merged.push(
              ...(await this.sendBatchSlice<T>(
                url,
                slice.slice(sub, sub + limit),
              )),
            );
          }
          return merged;
        },
      );
      out.push(...batchResult);
    }
    return out;
  }
}
