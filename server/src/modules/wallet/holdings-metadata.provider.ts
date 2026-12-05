import { Injectable } from "@nestjs/common";
import { setMaxListeners } from "node:events";
import { AppError } from "../../common/http";
import { NetworkService } from "../../common/network.service";
import { HoldingsMetadataCache } from "./holdings-metadata-cache";
import { HoldingsMetadataRpc, unavailable } from "./holdings-metadata-rpc";
import { metadataImage, publicMetadataImage } from "./holdings-metadata-uri";
import { HoldingsNftOwnership } from "./holdings-nft-ownership";

interface Result {
  imageUrl: string | null;
  dataSvg: boolean;
  error?: { code: string; message: string };
}
const IMAGE_TTL = 24 * 60 * 60 * 1000;
const MISSING_TTL = 60 * 60 * 1000;
const FAILURE_TTL = 60 * 1000;
const BUDGET_MS = 12000;

@Injectable()
export class HoldingsMetadataProvider {
  private readonly cache = new HoldingsMetadataCache();
  private readonly ownership: HoldingsNftOwnership;
  private readonly pending = new Map<string, Promise<Result>>();
  private httpActive = 0;
  private httpWaiters: (() => void)[] = [];
  constructor(private readonly network: NetworkService) {
    this.ownership = new HoldingsNftOwnership(new HoldingsMetadataRpc(network));
  }

  async resolve(
    chain: string,
    owner: string,
    contracts: { address: string; txHash?: string }[],
  ) {
    const images = new Map<string, string | null>();
    const failures: {
      chain: string;
      address: string;
      code: string;
      message: string;
    }[] = [];
    let dataSvgDiscarded = 0;
    const unique = new Map(
      contracts.map((contract) => [contract.address.toLowerCase(), contract]),
    );
    const deadline = AbortSignal.timeout(BUDGET_MS);
    setMaxListeners(0, deadline);
    await Promise.all(
      [...unique].map(async ([address, contract]) => {
        const key = `${chain}:${address}:owner:${owner.toLowerCase()}`;
        let request = this.pending.get(key);
        if (!request) {
          const signal = AbortSignal.timeout(BUDGET_MS);
          request = this.resolveOne(
            chain,
            address,
            owner,
            contract.txHash,
            signal,
          )
            .catch(failed)
            .finally(() => this.pending.delete(key));
          this.pending.set(key, request);
        }
        const result = await withDeadline(request, deadline);
        images.set(address, publicMetadataImage(result.imageUrl));
        if (result.dataSvg) dataSvgDiscarded++;
        if (result.error) failures.push({ chain, address, ...result.error });
      }),
    );
    return { images, failures, dataSvgDiscarded };
  }

  private async resolveOne(
    chain: string,
    address: string,
    owner: string,
    txHash: string | undefined,
    signal: AbortSignal,
  ): Promise<Result> {
    if (chain !== "bsc") return { imageUrl: null, dataSvg: false };
    const prefix = `${chain}:${address}`;
    const collection = await this.metadata(
      prefix + ":collection",
      address,
      "contractURI",
      [],
      signal,
    );
    if (collection.imageUrl) return collection;
    const discovered = await this.cache.get(
      `${prefix}:owner:${owner.toLowerCase()}`,
      async () => {
        try {
          return {
            owned: await this.ownership.discover(
              address,
              owner,
              txHash,
              signal,
            ),
          };
        } catch (error) {
          return { owned: null, error: failed(error).error };
        }
      },
      (value) =>
        value.error ? FAILURE_TTL : value.owned ? 60000 : MISSING_TTL,
    );
    if (!discovered.owned)
      return {
        ...collection,
        error: discovered.error ?? collection.error,
      };
    const { tokenId, standard } = discovered.owned;
    const token = await this.metadata(
      `${prefix}:${tokenId}`,
      address,
      standard === "721" ? "tokenURI" : "uri",
      [tokenId],
      signal,
    );
    return {
      ...token,
      dataSvg: collection.dataSvg || token.dataSvg,
      error: token.imageUrl ? undefined : (token.error ?? collection.error),
    };
  }

  private metadata(
    key: string,
    address: string,
    method: string,
    args: unknown[],
    signal: AbortSignal,
  ) {
    return this.cache.get(
      key,
      async (): Promise<Result> => {
        try {
          const value = await this.ownership.call(
            address,
            method,
            args,
            signal,
          );
          if (typeof value !== "string" || !value)
            return { imageUrl: null, dataSvg: false };
          const tokenId = args[0];
          const uri =
            method === "uri" && typeof tokenId === "string"
              ? value.replace(
                  /\{id\}/g,
                  BigInt(tokenId).toString(16).padStart(64, "0"),
                )
              : value;
          return await this.fetchMetadata(uri, signal);
        } catch (error) {
          return failed(error);
        }
      },
      (value) =>
        value.error ? FAILURE_TTL : value.imageUrl ? IMAGE_TTL : MISSING_TTL,
    );
  }

  private async fetchMetadata(uri: string, signal: AbortSignal) {
    // Network concurrency is global to this provider, including different owners.
    if (this.httpActive >= 4)
      await new Promise<void>((resolve) => this.httpWaiters.push(resolve));
    else this.httpActive++;
    try {
      signal.throwIfAborted();
      return await metadataImage(this.network, uri, signal);
    } finally {
      const next = this.httpWaiters.shift();
      if (next) next();
      else this.httpActive--;
    }
  }
}

function failed(error: unknown): Result {
  return {
    imageUrl: null,
    dataSvg: false,
    error: {
      code:
        error instanceof AppError && error.code.startsWith("HOLDINGS_METADATA_")
          ? error.code
          : "HOLDINGS_METADATA_UNAVAILABLE",
      message: "Official NFT image metadata unavailable",
    },
  };
}
function withDeadline(
  request: Promise<Result>,
  signal: AbortSignal,
): Promise<Result> {
  return new Promise((resolve) => {
    const timeout = () =>
      resolve(failed(unavailable("HOLDINGS_METADATA_TIMEOUT")));
    if (signal.aborted) {
      timeout();
      return;
    }
    signal.addEventListener("abort", timeout, { once: true });
    void request.then((value) => {
      signal.removeEventListener("abort", timeout);
      resolve(value);
    });
  });
}
