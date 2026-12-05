import { Injectable } from "@nestjs/common";
import { Interface, formatUnits, parseUnits } from "ethers";
import { MarketRpcProvider } from "../market/market-rpc.provider";
import type { ConnectedChain } from "./connected-wallet.service";

const FEEDS = {
  // https://data.chain.link/feeds/bsc/mainnet/bnb-usd (standard proxy)
  bsc: { proxy: "0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE", heartbeat: 27 },
  // https://data.chain.link/feeds/bsc/mainnet/sol-usd (also read on BSC)
  solana: {
    proxy: "0x0E8a53DD9c13589df6382F13dA6B3Ec8F919B323",
    heartbeat: 600,
  },
} as const;
const FEED = new Interface([
  "function decimals() view returns (uint8)",
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);

export interface NativePriceQuote {
  priceUsd: string;
  answer: bigint;
  decimals: number;
}

// Reuse the validated raw answer; no floating point or balance-dependent quote.
export function nativeValueUsd(
  chain: ConnectedChain,
  balance: string,
  quote: NativePriceQuote | null,
): string | null {
  if (!quote) return null;
  try {
    const tokenDecimals = chain === "bsc" ? 18 : 9;
    const rawBalance = parseUnits(balance, tokenDecimals);
    if (rawBalance < 0n) return null;
    return formatUnits(
      rawBalance * quote.answer,
      tokenDecimals + quote.decimals,
    );
  } catch {
    return null;
  }
}

@Injectable()
export class ChainlinkPriceProvider {
  private readonly cache = new Map<
    ConnectedChain,
    {
      until: number;
      updatedAt: bigint;
      quote: NativePriceQuote;
    }
  >();
  private readonly decimals = new Map<ConnectedChain, Promise<number>>();
  private readonly pending = new Map<
    ConnectedChain,
    Promise<NativePriceQuote | null>
  >();

  constructor(private readonly rpc: MarketRpcProvider) {}

  async native(chain: ConnectedChain, balance: string) {
    const quote = await this.quote(chain);
    const valueUsd = nativeValueUsd(chain, balance, quote);
    return quote && valueUsd !== null
      ? { priceUsd: quote.priceUsd, valueUsd }
      : null;
  }

  async quote(
    chain: ConnectedChain,
    checkedBlock?: string | (() => Promise<string>),
  ): Promise<NativePriceQuote | null> {
    const cached = this.cache.get(chain);
    const now = BigInt(Math.floor(Date.now() / 1000));
    if (
      cached &&
      cached.until > Date.now() &&
      this.fresh(chain, cached.updatedAt, now)
    )
      return cached.quote;
    this.cache.delete(chain);
    const existing = this.pending.get(chain);
    if (existing) return existing;
    const task = this.load(chain, checkedBlock);
    this.pending.set(chain, task);
    try {
      return await task;
    } finally {
      this.pending.delete(chain);
    }
  }

  private fresh(chain: ConnectedChain, updatedAt: bigint, now: bigint) {
    return (
      updatedAt > 0n &&
      updatedAt <= now + 60n &&
      now - updatedAt <= BigInt(Math.max(120, FEEDS[chain].heartbeat * 3))
    );
  }

  private async load(
    chain: ConnectedChain,
    checkedBlock?: string | (() => Promise<string>),
  ): Promise<NativePriceQuote | null> {
    try {
      const { proxy } = FEEDS[chain];
      // Validate BSC even when the balance itself was read on Solana.
      const block =
        typeof checkedBlock === "function"
          ? await checkedBlock()
          : (checkedBlock ?? (await this.rpc.bscBlock()));
      const call = async (method: string) => {
        const result = await this.rpc.read<string>("bsc", "eth_call", [
          { to: proxy, data: FEED.encodeFunctionData(method) },
          block,
        ]);
        return FEED.decodeFunctionResult(method, result);
      };
      let decimalsRead = this.decimals.get(chain);
      if (!decimalsRead) {
        decimalsRead = call("decimals").then(([raw]) => {
          const value = Number(raw);
          if (!Number.isInteger(value) || value < 1 || value > 18)
            throw new Error("Invalid feed decimals");
          return value;
        });
        this.decimals.set(chain, decimalsRead);
        void decimalsRead.catch(() => this.decimals.delete(chain));
      }
      const [decimals, [roundId, answer, , updatedAt, answeredInRound]] =
        await Promise.all([decimalsRead, call("latestRoundData")]);
      const now = BigInt(Math.floor(Date.now() / 1000));
      if (
        answer <= 0n ||
        roundId <= 0n ||
        answeredInRound <= 0n ||
        answeredInRound < roundId ||
        !this.fresh(chain, updatedAt as bigint, now)
      )
        return null;
      const quote = {
        priceUsd: formatUnits(answer, decimals),
        answer: answer as bigint,
        decimals,
      };
      this.cache.set(chain, {
        until: Date.now() + (chain === "bsc" ? 45_000 : 300_000),
        updatedAt: updatedAt as bigint,
        quote,
      });
      return quote;
    } catch {
      // All price failures are optional enrichment; never hide a real balance.
      // Do not log RPC URLs, upstream bodies or connected wallet addresses.
      return null;
    }
  }
}
