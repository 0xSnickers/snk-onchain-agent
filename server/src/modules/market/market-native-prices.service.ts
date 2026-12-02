import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { ChainlinkPriceProvider } from "../wallet/chainlink-price.provider";
import { MarketRpcProvider, tokenRpcError } from "./market-rpc.provider";
import type { MarketNativePrices } from "../../../../packages/contracts/src/market-native-prices";

@Injectable()
export class MarketNativePricesService {
  constructor(
    private readonly prices: ChainlinkPriceProvider,
    private readonly rpc: MarketRpcProvider,
  ) {}

  async current(): Promise<MarketNativePrices> {
    if (!process.env.BSC_RPC_URL?.trim())
      throw tokenRpcError("TOKEN_RPC_UNSET");
    let block: Promise<string> | undefined;
    const getBlock = () => (block ??= this.rpc.bscBlock());
    const quote = async (chain: "bsc" | "solana") => {
      try {
        return await this.prices.quote(chain, getBlock);
      } catch {
        return null;
      }
    };
    const [bnbQuote, solQuote] = await Promise.all([
      quote("bsc"),
      quote("solana"),
    ]);
    if (!bnbQuote && !solQuote)
      throw new AppError(
        "NATIVE_PRICES_UNAVAILABLE",
        "Official native USD prices are unavailable",
        502,
      );
    return {
      source: "CHAINLINK",
      quoteChain: "bsc",
      bnbPriceUsd: bnbQuote?.priceUsd ?? null,
      solPriceUsd: solQuote?.priceUsd ?? null,
      fetchedAt: new Date(Date.now()).toISOString(),
    };
  }
}
