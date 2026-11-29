import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { NetworkService } from "../../common/network.service";
import { quoteUnavailable, units } from "./pancake-quote.provider";
import {
  MarketUnsignedRouteProvider,
  evmAddress,
} from "./market-unsigned-route.provider";
import type { LifiTransaction } from "./market-unsigned-route.provider";
import type { ChainToken } from "./token-rpc.provider";
import type {
  MarketQuote,
  MarketQuoteRequest,
} from "../../../../packages/contracts/src/market-swap";

export const LIFI_NATIVE = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const LIFI_USDT = "0x55d398326f99059fF775485246999027B3197955";
const integer = (v: unknown): v is string =>
  typeof v === "string" &&
  /^(0|[1-9]\d{0,77})$/.test(v) &&
  BigInt(v) < 1n << 256n;
interface QuoteToken {
  address?: unknown;
  chainId?: unknown;
  decimals?: unknown;
}
interface Quote {
  tool?: unknown;
  action?: {
    fromChainId?: unknown;
    toChainId?: unknown;
    fromToken?: QuoteToken;
    toToken?: QuoteToken;
    fromAmount?: unknown;
    fromAddress?: unknown;
    toAddress?: unknown;
    slippage?: unknown;
  };
  estimate?: {
    fromAmount?: unknown;
    toAmount?: unknown;
    toAmountMin?: unknown;
    approvalAddress?: unknown;
  };
  transactionRequest?: LifiTransaction;
}
function matchingToken(
  token: QuoteToken | undefined,
  address: string,
  decimals: number,
) {
  return (
    token &&
    typeof token.address === "string" &&
    (token.address.toLowerCase() === address.toLowerCase() ||
      // Official responses may canonicalize the Eeee request placeholder to zero.
      (address === LIFI_NATIVE && /^0x0{40}$/i.test(token.address))) &&
    token.chainId === 56 &&
    token.decimals === decimals
  );
}
// NetworkService intentionally does not expose response bodies. Only its fixed
// HTTP status message is examined; arbitrary upstream text never leaves here.
function noRoute(error: unknown) {
  return (
    error instanceof AppError &&
    error.code === "UPSTREAM_HTTP_ERROR" &&
    /^Upstream HTTP 404(?:; retry later)?$/.test(error.message)
  );
}
function requestFailure(error: unknown) {
  return quoteUnavailable(
    error instanceof AppError && error.code === "UPSTREAM_RATE_LIMITED"
      ? "Li.Fi rate limited (429); no retry"
      : noRoute(error)
        ? "Li.Fi no route (404)"
        : "Li.Fi request failed or timed out",
  );
}
@Injectable()
export class LifiQuoteProvider {
  constructor(
    private readonly network: NetworkService,
    private readonly routes: MarketUnsignedRouteProvider,
  ) {}
  async quote(
    request: MarketQuoteRequest,
    token: ChainToken,
    raw: bigint,
    payDecimals: number,
    recipient: string,
    fetched: number,
  ): Promise<MarketQuote> {
    const input = request.payAsset === "BNB" ? LIFI_NATIVE : LIFI_USDT;
    const bps = { "0.2": 20n, "0.5": 50n, "1.0": 100n }[
      request.slippage ?? "0.5"
    ];
    const slippage = Number(bps) / 10000;
    const params = new URLSearchParams({
      fromChain: "56",
      toChain: "56",
      fromToken: input,
      toToken: request.tokenAddress,
      fromAmount: raw.toString(),
      fromAddress: recipient,
      toAddress: recipient,
      slippage: String(slippage),
      allowExchanges: "fly",
    });
    const key = process.env.LIFI_API_KEY?.trim();
    const headers: Record<string, string> = key
      ? { "x-lifi-api-key": key }
      : {};
    // One shared deadline across fly-first and unrestricted requests. No polling.
    const remaining = fetched + 15000 - Date.now();
    if (remaining <= 0)
      throw quoteUnavailable("Li.Fi quote expired during reads");
    const signal = AbortSignal.timeout(Math.min(12000, remaining));
    const get = () =>
      this.network.json<Quote>(
        `https://li.quest/v1/quote?${params}`,
        undefined,
        headers,
        signal,
      );
    let quote: Quote;
    try {
      quote = await get();
    } catch (error) {
      if (!noRoute(error)) throw requestFailure(error);
      params.delete("allowExchanges");
      try {
        quote = await get();
      } catch (fallback) {
        throw requestFailure(fallback);
      }
    }
    const action = quote?.action;
    const estimate = quote?.estimate;
    if (
      !action ||
      action.fromChainId !== 56 ||
      action.toChainId !== 56 ||
      !matchingToken(action.fromToken, input, payDecimals) ||
      !matchingToken(action.toToken, request.tokenAddress, token.decimals) ||
      action.fromAmount !== raw.toString() ||
      (estimate?.fromAmount != null &&
        estimate.fromAmount !== raw.toString()) ||
      (action.fromAddress != null &&
        (typeof action.fromAddress !== "string" ||
          action.fromAddress.toLowerCase() !== recipient.toLowerCase())) ||
      (action.toAddress != null &&
        (typeof action.toAddress !== "string" ||
          action.toAddress.toLowerCase() !== recipient.toLowerCase())) ||
      (action.slippage != null && action.slippage !== slippage) ||
      !integer(estimate?.toAmount) ||
      BigInt(estimate.toAmount) <= 0n ||
      typeof quote.tool !== "string" ||
      !/^[a-z0-9_-]{1,80}$/i.test(quote.tool)
    )
      throw quoteUnavailable(
        "Li.Fi returned no valid matching amount/token/chain/decimals quote",
      );
    const out = BigInt(estimate.toAmount);
    const minimum = estimate.toAmountMin;
    if (
      minimum != null &&
      (!integer(minimum) || BigInt(minimum) <= 0n || BigInt(minimum) > out)
    )
      throw quoteUnavailable("Li.Fi returned an invalid minimum output");
    const minOut =
      minimum == null
        ? (out * (10000n - bps)) / 10000n
        : BigInt(minimum as string);
    if (minOut <= 0n)
      throw quoteUnavailable("Li.Fi minimum output rounds to zero");
    const approval = estimate.approvalAddress;
    const warning =
      "Li.Fi unsigned draft only; not broadcast. Token transfer taxes and gas are unverified. " +
      "Platform/route fees unknown (feeAmount=null); excludes gas. Path lists endpoints only." +
      (minimum == null
        ? ` Minimum output calculated locally as floor(toAmount * (10000 - ${bps}) / 10000); upstream omitted toAmountMin.`
        : "") +
      (request.payAsset !== "BNB"
        ? evmAddress(approval)
          ? ` Allowance may be required with spender=${approval}; this app does not send approve.`
          : " Approval spender unknown; this app does not send approve."
        : "");
    const route = this.routes.lifi(
      quote.transactionRequest,
      recipient,
      minOut,
      token.decimals,
      fetched + 15000,
      warning,
    );
    if (Date.now() >= fetched + 15000)
      throw quoteUnavailable("Li.Fi quote expired during reads");
    return {
      chain: "bsc",
      tokenAddress: request.tokenAddress,
      tokenSymbol: token.symbol,
      tokenDecimals: token.decimals,
      payAsset: request.payAsset,
      payAmount: request.amount,
      outAmount: units(out, token.decimals),
      outAmountRaw: out.toString(),
      minOutAmount: units(minOut, token.decimals),
      feeAmount: null,
      dex: "LIFI",
      venue: quote.tool,
      source: "LIFI_V1_QUOTE",
      routerOrPool: route.to!,
      pairAddress: "",
      path: [input, request.tokenAddress],
      blockNumber: "",
      fetchedAt: new Date(fetched).toISOString(),
      expiresAt: new Date(fetched + 15000).toISOString(),
      warning,
      unsignedRoute: route,
    };
  }
}
