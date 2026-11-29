import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { imageUrl } from "../../common/image-url";
import { NetworkService } from "../../common/network.service";

interface Pair {
  chainId?: string;
  baseToken?: { address?: string };
  info?: { imageUrl?: unknown };
  liquidity?: { usd?: number };
}
interface ImageResult {
  imageUrl: string | null;
  error?: { code: string; message: string };
}
const BATCH_SIZE = 30;
const LOGO_TTL = 24 * 60 * 60 * 1000;
const MISSING_TTL = 60 * 60 * 1000;
const FAILURE_TTL = 60 * 1000;

@Injectable()
export class HoldingsImagesProvider {
  private cache = new Map<string, { until: number; result: ImageResult }>();
  private pending = new Map<string, Promise<ImageResult>>();
  private active = 0;
  private waiters: (() => void)[] = [];
  constructor(private readonly network: NetworkService) {}

  async resolve(chain: string, addresses: string[]) {
    const unique = [
      ...new Set(addresses.map((address) => normalize(chain, address))),
    ];
    const missing = unique.filter((address) => {
      const key = `${chain}:${address}`;
      return (
        !this.pending.has(key) &&
        (this.cache.get(key)?.until ?? 0) <= Date.now()
      );
    });
    for (let start = 0; start < missing.length; start += BATCH_SIZE) {
      const batch = missing.slice(start, start + BATCH_SIZE);
      const request = this.batch(chain, batch);
      for (const address of batch) {
        const key = `${chain}:${address}`;
        const result = request.then((results) => results.get(address)!);
        this.pending.set(key, result);
        void result.then((value) => {
          if (this.cache.size >= 2000)
            this.cache.delete(this.cache.keys().next().value!);
          const ttl = value.error
            ? FAILURE_TTL
            : value.imageUrl
              ? LOGO_TTL
              : MISSING_TTL;
          this.cache.set(key, { until: Date.now() + ttl, result: value });
          this.pending.delete(key);
        });
      }
    }
    const images = new Map<string, string | null>();
    const failures: {
      chain: string;
      address: string;
      code: string;
      message: string;
    }[] = [];
    await Promise.all(
      unique.map(async (address) => {
        const key = `${chain}:${address}`;
        const value = await (this.pending.get(key) ??
          this.cache.get(key)!.result);
        images.set(address, value.imageUrl);
        if (value.error) failures.push({ chain, address, ...value.error });
      }),
    );
    return { images, failures };
  }

  private async batch(
    chain: string,
    addresses: string[],
  ): Promise<Map<string, ImageResult>> {
    // A provider-wide semaphore also bounds concurrent calls from different holdings requests.
    if (this.active >= 2)
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    else this.active++;
    try {
      const payload = await this.network.json<{ pairs?: Pair[] | null }>(
        `https://api.dexscreener.com/latest/dex/tokens/${addresses.map(encodeURIComponent).join(",")}`,
        undefined,
        {},
        AbortSignal.timeout(4000),
      );
      if (!payload || (payload.pairs !== null && !Array.isArray(payload.pairs)))
        throw new AppError(
          "HOLDINGS_IMAGES_INVALID_RESPONSE",
          "DEX Screener returned invalid image metadata",
          502,
        );
      const results = new Map<string, ImageResult>(
        addresses.map((address) => [address, { imageUrl: null }]),
      );
      const pairs = (payload.pairs ?? [])
        .filter((pair) => pair?.chainId === chain)
        .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
      for (const pair of pairs) {
        if (typeof pair.baseToken?.address !== "string") continue;
        // info.imageUrl belongs to the base token; never assign it to a quote token.
        const address = normalize(chain, pair.baseToken.address);
        if (!results.has(address) || results.get(address)!.imageUrl) continue;
        const url = publicLogo(pair.info?.imageUrl);
        if (url) results.set(address, { imageUrl: url });
      }
      return results;
    } catch (error) {
      const failure = {
        code:
          error instanceof AppError
            ? error.code
            : "HOLDINGS_IMAGES_UNAVAILABLE",
        message: "DEX Screener image metadata unavailable",
      };
      return new Map(
        addresses.map((address) => [
          address,
          { imageUrl: null, error: failure },
        ]),
      );
    } finally {
      const next = this.waiters.shift();
      if (next) next();
      else this.active--;
    }
  }
}
function normalize(chain: string, address: string) {
  return chain === "solana" ? address : address.toLowerCase();
}
function publicLogo(value: unknown) {
  const url = imageUrl(value);
  if (!url) return null;
  const host = new URL(url).hostname.replace(/\.$/, "");
  return host === "gmgn.ai" || host.endsWith(".gmgn.ai") ? null : url;
}
