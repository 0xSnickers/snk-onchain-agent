import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { imageUrl } from "../../common/image-url";
import { NetworkService } from "../../common/network.service";
import type { CollectedEvent } from "./watch-adapter";
import { WSOL } from "./watch-solana-evidence";

interface Token {
  address?: string;
  symbol?: unknown;
  name?: unknown;
}
interface Pair {
  chainId?: string;
  baseToken?: Token;
  quoteToken?: Token;
  info?: { imageUrl?: unknown; icon?: unknown };
  liquidity?: { usd?: number };
}
interface Profile {
  chainId?: string;
  tokenAddress?: string;
  icon?: unknown;
}
type Metadata = Pick<
  CollectedEvent,
  | "tokenSymbol"
  | "tokenName"
  | "imageUrl"
  | "metadataSource"
  | "metadataFetchedAt"
  | "metadataErrorCode"
>;
export function watchLogo(value: unknown) {
  const safe = imageUrl(value);
  if (!safe) return null;
  const host = new URL(safe).hostname.toLowerCase().replace(/\.$/, "");
  return host === "gmgn.ai" || host.endsWith(".gmgn.ai") ? null : safe;
}
const cleanText = (value: unknown, max: number) =>
  typeof value === "string" &&
  value.trim() &&
  value.length <= max &&
  ![...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
    ? value.trim()
    : null;

/** Official public metadata only. No prices are consumed. Cache is chain/mint
 * scoped, bounded and independent of wallet identities and trade classification.
 * Sequential batches bound HTTP concurrency; pending calls are merged globally.
 */
@Injectable()
export class WatchTokenMetadataProvider {
  private cache = new Map<string, { until: number; result: Metadata }>();
  private tail: Promise<void> = Promise.resolve();
  constructor(private readonly network: NetworkService) {}

  async enrich(chain: string, events: CollectedEvent[]) {
    const task = this.tail.then(() => this.resolve(chain, events));
    this.tail = task.catch(() => undefined);
    await task;
  }
  private async resolve(chain: string, events: CollectedEvent[]) {
    const normalized = (mint: string) =>
      chain === "solana" ? mint : mint.toLowerCase();
    const addresses = [
      ...new Set(
        events
          .flatMap((e) => [
            e.tokenAddress,
            ...(e.tradeId && e.quoteTokenAddress ? [e.quoteTokenAddress] : []),
          ])
          .map(normalized),
      ),
    ];
    const missing = addresses.filter(
      (a) =>
        a !== "native" &&
        (this.cache.get(`${chain}:${a}`)?.until ?? 0) <= Date.now(),
    );
    for (let start = 0; start < missing.length; start += 30) {
      const batch = missing.slice(start, start + 30),
        now = new Date();
      const results = new Map<string, Metadata>(
        batch.map((a) => [
          a,
          {
            tokenSymbol: null,
            tokenName: null,
            imageUrl: null,
            metadataSource: "DEXSCREENER",
            metadataFetchedAt: now,
            metadataErrorCode: null,
          },
        ]),
      );
      try {
        const pairs = await this.network.json<Pair[]>(
          `https://api.dexscreener.com/tokens/v1/${encodeURIComponent(chain)}/${batch.map(encodeURIComponent).join(",")}`,
          undefined,
          {},
          AbortSignal.timeout(4000),
        );
        if (!Array.isArray(pairs)) throw new Error("invalid metadata");
        for (const pair of [...pairs]
          .filter((p) => p?.chainId === chain)
          .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))) {
          for (const [token, base] of [
            [pair.baseToken, true],
            [pair.quoteToken, false],
          ] as const) {
            if (typeof token?.address !== "string") continue;
            const result = results.get(normalized(token.address));
            if (!result) continue;
            result.tokenSymbol ||= cleanText(token.symbol, 64);
            result.tokenName ||= cleanText(token.name, 128);
            // Pair images belong only to base; never apply another asset's logo.
            if (base)
              result.imageUrl ||=
                watchLogo(pair.info?.imageUrl) ?? watchLogo(pair.info?.icon);
          }
        }
        if ([...results.values()].some((m) => !m.imageUrl)) {
          // Official profiles expose `icon`, independently of legacy pair info.
          for (const path of ["latest", "recent-updates"]) {
            const profiles = await this.network.json<Profile[]>(
              `https://api.dexscreener.com/token-profiles/${path}/v1`,
              undefined,
              {},
              AbortSignal.timeout(4000),
            );
            if (!Array.isArray(profiles)) throw new Error("invalid profiles");
            for (const p of profiles) {
              if (p?.chainId !== chain || typeof p.tokenAddress !== "string")
                continue;
              const result = results.get(normalized(p.tokenAddress));
              if (result) result.imageUrl ||= watchLogo(p.icon);
            }
            if ([...results.values()].every((m) => m.imageUrl)) break;
          }
        }
      } catch (error) {
        const code =
          error instanceof AppError && error.code === "UPSTREAM_RATE_LIMITED"
            ? "WATCH_METADATA_RATE_LIMITED"
            : "WATCH_METADATA_UNAVAILABLE";
        for (const m of results.values()) m.metadataErrorCode = code;
      }
      for (const [a, result] of results) {
        if (this.cache.size >= 2000)
          this.cache.delete(this.cache.keys().next().value!);
        const ttl = result.metadataErrorCode
          ? 60000
          : result.tokenSymbol && result.imageUrl
            ? 86400000
            : 3600000;
        this.cache.set(`${chain}:${a}`, { until: Date.now() + ttl, result });
      }
      // Never continue to other batches after a rate-limit response.
      if (
        [...results.values()].some(
          (m) => m.metadataErrorCode === "WATCH_METADATA_RATE_LIMITED",
        )
      )
        break;
    }
    for (const e of events) {
      if (chain === "solana" && e.tokenAddress === "native") {
        e.tokenSymbol = "SOL";
        e.tokenName = "Solana";
        continue;
      }
      if (chain === "bsc" && e.tokenAddress === "native") {
        e.tokenSymbol = "BNB";
        e.tokenName = "BNB";
        continue;
      }
      const metadata = this.cache.get(
        `${chain}:${normalized(e.tokenAddress)}`,
      )?.result;
      if (!metadata) {
        e.metadataErrorCode = "WATCH_METADATA_RATE_LIMITED";
        continue;
      }
      e.tokenSymbol = metadata.tokenSymbol ?? e.tokenSymbol;
      e.tokenName = metadata.tokenName ?? e.tokenName;
      e.imageUrl = metadata.imageUrl ?? watchLogo(e.imageUrl);
      e.metadataSource = metadata.metadataSource;
      e.metadataFetchedAt = metadata.metadataFetchedAt;
      e.metadataErrorCode = metadata.metadataErrorCode;
      if (e.quoteTokenAddress === WSOL) e.quoteTokenSymbol = "SOL";
    }
    for (const e of events) {
      if (e.quoteTokenAddress && e.quoteTokenAddress !== "native")
        e.quoteTokenSymbol ||= this.cache.get(
          `${chain}:${normalized(e.quoteTokenAddress)}`,
        )?.result.tokenSymbol;
    }
  }
}
