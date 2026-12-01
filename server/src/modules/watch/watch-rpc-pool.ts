import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";

const ENDPOINT_COOLDOWN_MS = 60_000;
const UNSUPPORTED_METHOD_TTL_MS = 24 * 60 * 60 * 1000;

export function validateRpcUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(loopback && url.protocol === "http:"))
      return "WATCH_RPC_INVALID";
    if (url.username || url.password || url.hash) return "WATCH_RPC_INVALID";
    return null;
  } catch {
    return "WATCH_RPC_INVALID";
  }
}

export function validateWsUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "wss:" && !(loopback && url.protocol === "ws:"))
      return "WATCH_RPC_INVALID";
    if (url.username || url.password || url.hash) return "WATCH_RPC_INVALID";
    return null;
  } catch {
    return "WATCH_RPC_INVALID";
  }
}

export function isAlchemyUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "alchemy.com" || host.endsWith(".alchemy.com");
  } catch {
    return false;
  }
}

export function isChainstackUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "chainstack.com" || host.endsWith(".chainstack.com");
  } catch {
    return false;
  }
}

/** Max JSON-RPC batch size safe for the endpoint's free-tier RPS burst cap. */
export function maxBatchSizeForEndpoint(url: string, defaultMax = 8): number {
  return isChainstackUrl(url) ? Math.min(2, defaultMax) : defaultMax;
}

/** Tracks per-endpoint rate-limit cooldowns, method capabilities, and round-robin
 * rotation across healthy multi-vendor RPC endpoints.
 */
export class WatchRpcPool {
  private readonly cooldownUntil = new Map<string, number>();
  private readonly unsupportedUntil = new Map<string, number>();
  private readonly rrCursor = new Map<string, number>();

  markRateLimited(url: string, now = Date.now()) {
    this.cooldownUntil.set(url, now + ENDPOINT_COOLDOWN_MS);
  }

  markUnsupported(url: string, method: string, now = Date.now()) {
    this.unsupportedUntil.set(
      `${url}::${method}`,
      now + UNSUPPORTED_METHOD_TTL_MS,
    );
  }

  isMethodUnsupported(url: string, method: string, now = Date.now()): boolean {
    return (this.unsupportedUntil.get(`${url}::${method}`) ?? 0) > now;
  }

  select(
    chain: ActiveWatchChain,
    urls: string[],
    method: string,
    alchemyOnly: boolean,
  ): string[] {
    const now = Date.now();
    let eligible = alchemyOnly ? urls.filter(isAlchemyUrl) : urls;
    // Chainstack free plan blocks getSignaturesForAddress (-32002); skip proactively when others exist.
    if (method === "getSignaturesForAddress") {
      const nonChainstack = eligible.filter((u) => !isChainstackUrl(u));
      if (nonChainstack.length) eligible = nonChainstack;
    }
    const supported = eligible.filter(
      (u) => !this.isMethodUnsupported(u, method, now),
    );
    const pool = supported.length ? supported : eligible;
    const ready = pool.filter((u) => (this.cooldownUntil.get(u) ?? 0) <= now);
    const cooling = pool.filter((u) => (this.cooldownUntil.get(u) ?? 0) > now);
    if (ready.length <= 1) return [...ready, ...cooling];

    // Rotate starting endpoint across healthy providers so monthly free-tier quotas share load.
    const key = `${chain}:${method}`;
    const idx = (this.rrCursor.get(key) ?? 0) % ready.length;
    this.rrCursor.set(key, idx + 1);
    const rotated = [...ready.slice(idx), ...ready.slice(0, idx)];
    return [...rotated, ...cooling];
  }
}
