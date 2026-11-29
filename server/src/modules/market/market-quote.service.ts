import { ConnectedWalletService } from "../wallet/connected-wallet.service";
import { LifiQuoteProvider } from "./lifi-quote.provider";
import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { MarketRpcProvider } from "./market-rpc.provider";
import { TokenRpcProvider } from "./token-rpc.provider";
import { tokenAddress } from "./token-address";
import { JupiterQuoteProvider } from "./jupiter-quote.provider";
import { MarketUnsignedRouteProvider } from "./market-unsigned-route.provider";
import {
  PancakeQuoteProvider,
  BSC_USDT,
  WBNB,
  PANCAKE_ROUTER,
  amountRaw,
  units,
  quoteUnavailable,
} from "./pancake-quote.provider";
import type {
  MarketQuote,
  MarketQuoteRequest,
} from "../../../../packages/contracts/src/market-swap";

@Injectable()
export class MarketQuoteService {
  constructor(
    private readonly rpc: MarketRpcProvider,
    private readonly tokens: TokenRpcProvider,
    private readonly pancake: PancakeQuoteProvider,
    private readonly jupiter: JupiterQuoteProvider,
    private readonly routes: MarketUnsignedRouteProvider,
    private readonly lifi: LifiQuoteProvider,
    private readonly connectedWallet: ConnectedWalletService,
  ) {}
  validate(request: MarketQuoteRequest) {
    const { chain, payAsset, amount, slippage } = request;
    const address = tokenAddress(chain, request.tokenAddress);
    if (!(chain === "bsc" ? ["BNB", "USDT"] : ["SOL"]).includes(payAsset))
      throw new AppError(
        "QUOTE_PAY_ASSET_INVALID",
        "BSC supports BNB/USDT; Solana supports SOL only (USDT route unverified)",
        400,
      );
    if (
      typeof amount !== "string" ||
      amount.length > 120 ||
      !/^\d+(?:\.\d+)?$/.test(amount) ||
      !/[1-9]/.test(amount)
    )
      throw new AppError(
        "QUOTE_AMOUNT_INVALID",
        "Amount must be a positive decimal string without exponent",
        400,
      );
    if (slippage !== undefined && !["0.2", "0.5", "1.0"].includes(slippage))
      throw new AppError("QUOTE_SLIPPAGE_INVALID", "Unsupported slippage", 400);
    amountRaw(amount, chain === "solana" ? 9 : 18);
    return address;
  }
  async quote(request: MarketQuoteRequest): Promise<MarketQuote> {
    const address = this.validate(request);
    const { chain, payAsset, amount } = request;
    const { address: recipient } = await this.connectedWallet.current(chain);
    const bps = { "0.2": 20n, "0.5": 50n, "1.0": 100n }[
      request.slippage ?? "0.5"
    ];
    if (chain === "solana") {
      const token = await this.tokens.solana(address);
      const quote = await this.jupiter.quote(
        address,
        token,
        amount,
        amountRaw(amount, 9),
        bps,
      );
      return { ...quote, unsignedRoute: this.routes.solana(recipient) };
    }
    const block = await this.rpc.bscBlock();
    const fetched = Date.now();
    const token = await this.tokens.bsc(address, block);
    const input = payAsset === "BNB" ? WBNB : BSC_USDT;
    const decimals =
      payAsset === "BNB" ? 18 : (await this.tokens.bsc(input, block)).decimals;
    const raw = amountRaw(amount, decimals);
    const normalized = { ...request, tokenAddress: address };
    const [lifi, pancake] = await Promise.allSettled([
      this.lifi.quote(normalized, token, raw, decimals, recipient, fetched),
      this.pancakeQuote(
        normalized,
        token,
        raw,
        bps,
        input,
        block,
        fetched,
        recipient,
      ),
    ]);
    if (Date.now() - fetched >= 15000)
      throw quoteUnavailable(
        "Chain quote expired during reads; request a fresh quote",
      );
    const reason = (result: PromiseSettledResult<MarketQuote>, name: string) =>
      result.status === "rejected" &&
      result.reason instanceof AppError &&
      result.reason.code === "QUOTE_UNAVAILABLE"
        ? result.reason.message
        : `${name} unavailable (request/read failed)`;
    if (
      lifi.status === "fulfilled" &&
      (pancake.status === "rejected" ||
        BigInt(lifi.value.outAmountRaw) >= BigInt(pancake.value.outAmountRaw))
    )
      return {
        ...lifi.value,
        warning:
          lifi.value.warning +
          (pancake.status === "rejected"
            ? ` Comparison unavailable: ${reason(pancake, "PancakeSwap V2")}.`
            : ""),
      };
    // Exact ties deterministically select Li.Fi; route and amount stay together.
    if (pancake.status === "fulfilled")
      return {
        ...pancake.value,
        warning:
          pancake.value.warning +
          (lifi.status === "rejected" ? ` ${reason(lifi, "Li.Fi")}.` : ""),
      };
    throw quoteUnavailable(
      `${reason(lifi, "Li.Fi")}; ${reason(pancake, "PancakeSwap V2")}. No market-price fallback.`,
    );
  }
  private async pancakeQuote(
    request: MarketQuoteRequest,
    token: { symbol: string | null; decimals: number },
    raw: bigint,
    bps: bigint,
    input: string,
    block: string,
    fetched: number,
    recipient: string,
  ): Promise<MarketQuote> {
    const { chain, tokenAddress: address, payAsset, amount } = request;
    const result = await this.pancake.quote(input, address, raw, block);
    const minOut = (result.out * (10000n - bps)) / 10000n;
    if (minOut <= 0n)
      throw quoteUnavailable("PancakeSwap V2 minimum output rounds to zero");
    return {
      chain,
      tokenAddress: address,
      tokenSymbol: token.symbol,
      tokenDecimals: token.decimals,
      payAsset,
      payAmount: amount,
      outAmount: units(result.out, token.decimals),
      outAmountRaw: result.out.toString(),
      minOutAmount: units(minOut, token.decimals),
      feeAmount: null,
      dex: "PANCAKESWAP_V2",
      routerOrPool: PANCAKE_ROUTER,
      pairAddress: result.pairAddress,
      path: result.path,
      source: "BSC_RPC_PANCAKE_V2_GETAMOUNTSOUT",
      blockNumber: block,
      fetchedAt: new Date(fetched).toISOString(),
      expiresAt: new Date(fetched + 15000).toISOString(),
      warning:
        "Read-only router quote; token transfer taxes, gas and execution-channel fees are not included or verified. No broadcast.",
      unsignedRoute: this.routes.bsc(
        payAsset,
        raw,
        minOut,
        token.decimals,
        result.path,
        fetched + 15000,
        recipient,
      ),
    };
  }
}
