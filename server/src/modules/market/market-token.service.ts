import { Injectable } from "@nestjs/common";
import { imageUrl } from "../../common/image-url";
import { NetworkService } from "../../common/network.service";
import { MarketRpcProvider } from "./market-rpc.provider";
import { TokenRpcProvider } from "./token-rpc.provider";
import { tokenAddress } from "./token-address";
import type {
  MarketSwapChain as MarketChain,
  MarketToken,
} from "../../../../packages/contracts/src/market-swap";

@Injectable()
export class MarketTokenService {
  constructor(
    private readonly rpc: MarketRpcProvider,
    private readonly tokens: TokenRpcProvider,
    private readonly network: NetworkService,
  ) {}
  async resolve(chain: MarketChain, input: string): Promise<MarketToken> {
    const address = tokenAddress(chain, input);
    const token =
      chain === "bsc"
        ? await this.tokens.bsc(address, await this.rpc.bscBlock())
        : await this.tokens.solana(address);
    const result: MarketToken = {
      chain,
      address,
      ...token,
      imageUrl: null,
      pair: null,
      fetchedAt: new Date().toISOString(),
    };
    // Only after RPC has proved the token. Metadata never proves a pool or a swap price.
    try {
      const payload = await this.network.json<{
        pairs?: {
          chainId?: string;
          baseToken?: { address?: string; name?: string };
          info?: { imageUrl?: unknown };
        }[];
      }>(
        `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(address)}`,
        undefined,
        {},
        AbortSignal.timeout(3000),
      );
      const pairs = Array.isArray(payload?.pairs) ? payload.pairs : [];
      const pair = pairs.find(
        (p) =>
          p.chainId === chain &&
          (chain === "bsc"
            ? p.baseToken?.address?.toLowerCase()
            : p.baseToken?.address) === address,
      );
      if (pair) {
        const url = imageUrl(pair.info?.imageUrl);
        const host = url ? new URL(url).hostname.replace(/\.$/, "") : "";
        result.imageUrl =
          host === "gmgn.ai" || host.endsWith(".gmgn.ai") ? null : url;
        const name = pair.baseToken?.name;
        if (
          !result.name &&
          typeof name === "string" &&
          name.trim() &&
          name.length <= 256 &&
          ![...name].some(
            (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
          )
        )
          result.name = name.trim();
        result.sources.push("DEXSCREENER");
      }
    } catch {
      /* Optional metadata outage never hides a verified chain token. */
    }
    result.fetchedAt = new Date().toISOString();
    return result;
  }
}
