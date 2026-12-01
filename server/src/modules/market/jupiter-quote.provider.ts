import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { NetworkService } from "../../common/network.service";
import { quoteUnavailable, units } from "./pancake-quote.provider";
import type { ChainToken } from "./token-rpc.provider";
import type { MarketQuote } from "../../../../packages/contracts/src/market-swap";

export const WRAPPED_SOL = "So11111111111111111111111111111111111111112";
const integer = (v: unknown): v is string =>
  typeof v === "string" && /^(0|[1-9]\d{0,77})$/.test(v);
interface Order {
  inputMint?: unknown;
  outputMint?: unknown;
  inAmount?: unknown;
  outAmount?: unknown;
  otherAmountThreshold?: unknown;
  router?: unknown;
  contextSlot?: unknown;
  errorCode?: unknown;
  platformFee?: { amount?: unknown; feeMint?: unknown };
  feeMint?: unknown;
}
@Injectable()
export class JupiterQuoteProvider {
  constructor(private readonly network: NetworkService) {}
  async quote(
    address: string,
    token: ChainToken,
    amount: string,
    raw: bigint,
    bps: bigint,
  ): Promise<MarketQuote> {
    if (address === WRAPPED_SOL)
      throw quoteUnavailable("Payment and target are the same mint; no swap");
    if (raw > (1n << 64n) - 1n)
      throw new AppError(
        "QUOTE_AMOUNT_INVALID",
        "SOL amount exceeds u64 lamports",
        400,
      );
    const fetched = Date.now();
    const params = new URLSearchParams({
      inputMint: WRAPPED_SOL,
      outputMint: address,
      amount: raw.toString(),
      slippageBps: bps.toString(),
    });
    let order: Order;
    try {
      // Official V2 quote-only request: no key, taker, transaction or /execute.
      // https://developers.jup.ag/docs/swap
      order = await this.network.json<Order>(
        `https://api.jup.ag/swap/v2/order?${params}`,
      );
    } catch (error) {
      throw new AppError(
        error instanceof AppError && error.code === "UPSTREAM_RATE_LIMITED"
          ? "QUOTE_UPSTREAM_RATE_LIMITED"
          : "QUOTE_UPSTREAM_UNAVAILABLE",
        "Jupiter V2 quote request failed or was rate limited; no market-price fallback",
        502,
      );
    }
    if (
      !order ||
      order.errorCode != null ||
      order.inputMint !== WRAPPED_SOL ||
      order.outputMint !== address ||
      order.inAmount !== raw.toString() ||
      !integer(order.outAmount) ||
      BigInt(order.outAmount) <= 0n ||
      typeof order.router !== "string" ||
      !["metis", "jupiterz", "dflow", "okx"].includes(order.router)
    )
      throw quoteUnavailable(
        "Jupiter V2 returned no valid matching quote/route",
      );
    const threshold = order.otherAmountThreshold;
    if (
      threshold != null &&
      (!integer(threshold) ||
        BigInt(threshold) <= 0n ||
        BigInt(threshold) > BigInt(order.outAmount))
    )
      throw quoteUnavailable("Jupiter V2 returned an invalid minimum output");
    if (Date.now() - fetched >= 15000)
      throw quoteUnavailable("Jupiter quote expired during reads");
    const mint = order.platformFee?.feeMint ?? order.feeMint;
    const feeRaw = order.platformFee?.amount;
    const feeDecimals =
      mint === WRAPPED_SOL ? 9 : mint === address ? token.decimals : null;
    const feeAmount =
      integer(feeRaw) && feeDecimals !== null
        ? units(BigInt(feeRaw), feeDecimals)
        : null;
    const slot = order.contextSlot;
    return {
      chain: "solana",
      tokenAddress: address,
      tokenSymbol: token.symbol,
      tokenDecimals: token.decimals,
      payAsset: "SOL",
      payAmount: amount,
      outAmount: units(BigInt(order.outAmount), token.decimals),
      outAmountRaw: order.outAmount,
      minOutAmount: integer(threshold)
        ? units(BigInt(threshold), token.decimals)
        : null,
      feeAmount,
      feeAsset: feeAmount === null ? null : String(mint),
      dex: "JUPITER",
      routerOrPool: order.router,
      pairAddress: "",
      // Endpoints only: do not claim a single pool or infer intermediate hops.
      path: [WRAPPED_SOL, address],
      source: "JUPITER_SWAP_V2_ORDER",
      blockNumber: integer(slot)
        ? slot
        : typeof slot === "number" && Number.isSafeInteger(slot) && slot >= 0
          ? String(slot)
          : "",
      fetchedAt: new Date(fetched).toISOString(),
      expiresAt: new Date(fetched + 15000).toISOString(),
      warning:
        "Jupiter V2 router quote; path lists endpoints only. Fee is a proven platform fee in feeAsset mint units, or unknown; excludes priority fees/tips and gas. No signed transaction." +
        (threshold == null
          ? " Upstream omitted minimum output; minOutAmount is unknown."
          : ""),
    };
  }
}
