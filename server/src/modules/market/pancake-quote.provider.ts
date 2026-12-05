import { Injectable } from "@nestjs/common";
import { Interface } from "ethers";
import { AppError } from "../../common/http";
import { MarketRpcProvider } from "./market-rpc.provider";

// Official deployments (Router/WBNB):
// https://github.com/pancakeswap/pancake-smart-contracts/blob/master/projects/exchange-protocol/config.ts
// Factory: https://github.com/pancakeswap/pancake-swap-sdk/blob/master/src/constants.ts
// Binance Pegged USDT: https://github.com/pancakeswap/token-list/blob/main/lists/pancakeswap-extended.json
export const PANCAKE_ROUTER = "0x10ed43c718714eb63d5aa57b78b54704e256024e";
export const PANCAKE_FACTORY = "0xca143ce32fe78f1f7019d7d551a6402fc5350c73";
export const WBNB = "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c";
export const BSC_USDT = "0x55d398326f99059ff775485246999027b3197955";
const ROUTER = new Interface([
  "function factory() view returns (address)",
  "function WETH() view returns (address)",
  "function getAmountsOut(uint256,address[]) view returns (uint256[])",
]);
const FACTORY = new Interface([
  "function getPair(address,address) view returns (address)",
]);
export function quoteUnavailable(message: string) {
  return new AppError("QUOTE_UNAVAILABLE", message, 409);
}
export function units(value: bigint, decimals: number) {
  if (!decimals) return value.toString();
  const digits = value.toString().padStart(decimals + 1, "0");
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return digits.slice(0, -decimals) + (fraction ? "." + fraction : "");
}
export function amountRaw(amount: string, decimals: number) {
  const [whole, fraction = ""] = amount.split(".");
  if (fraction.length > decimals && /[1-9]/.test(fraction.slice(decimals)))
    throw new AppError(
      "QUOTE_AMOUNT_INVALID",
      "Amount exceeds payment asset decimals",
      400,
    );
  const raw = BigInt(whole + fraction.slice(0, decimals).padEnd(decimals, "0"));
  if (raw <= 0n || raw >= 1n << 256n)
    throw new AppError(
      "QUOTE_AMOUNT_INVALID",
      "Amount is outside uint256 range",
      400,
    );
  return raw;
}
@Injectable()
export class PancakeQuoteProvider {
  constructor(private readonly rpc: MarketRpcProvider) {}
  async quote(input: string, output: string, amount: bigint, block: string) {
    if (input === output)
      throw quoteUnavailable(
        "Payment and target are the same asset; no swap pair",
      );
    const call = async (
      to: string,
      abi: Interface,
      method: string,
      args: unknown[] = [],
    ) => {
      const raw = await this.rpc.read<string>("bsc", "eth_call", [
        { to, data: abi.encodeFunctionData(method, args) },
        block,
      ]);
      try {
        return abi.decodeFunctionResult(method, raw)[0];
      } catch {
        throw quoteUnavailable(
          "PancakeSwap V2 returned an unreadable pool/route response",
        );
      }
    };
    try {
      const [factory, wrapped, pair] = (await Promise.all([
        call(PANCAKE_ROUTER, ROUTER, "factory"),
        call(PANCAKE_ROUTER, ROUTER, "WETH"),
        call(PANCAKE_FACTORY, FACTORY, "getPair", [input, output]),
      ])) as [string, string, string];
      if (
        factory.toLowerCase() !== PANCAKE_FACTORY ||
        wrapped.toLowerCase() !== WBNB
      )
        throw quoteUnavailable(
          "PancakeSwap V2 router factory/WBNB verification failed",
        );
      if (/^0x0{40}$/i.test(pair))
        throw quoteUnavailable(
          "No direct PancakeSwap V2 pair; V3 and multi-hop routes are not verified",
        );
      const path = [input, output];
      // Official read formula (includes pool fee, not token transfer tax):
      // https://github.com/pancakeswap/pancake-swap-periphery/blob/master/contracts/PancakeRouter.sol#getAmountsOut
      const amounts = (await call(PANCAKE_ROUTER, ROUTER, "getAmountsOut", [
        amount,
        path,
      ])) as bigint[];
      if (amounts.length !== 2 || amounts[0] !== amount || amounts[1] <= 0n)
        throw quoteUnavailable(
          "PancakeSwap V2 has no positive output for this amount",
        );
      return { out: amounts[1], pairAddress: pair.toLowerCase(), path };
    } catch (error) {
      if (error instanceof AppError && error.code === "TOKEN_RPC_REVERT")
        throw quoteUnavailable(
          "PancakeSwap V2 pool read reverted; liquidity or route unavailable",
        );
      if (error instanceof AppError && error.code === "TOKEN_RPC_ERROR")
        throw quoteUnavailable(
          "PancakeSwap V2 pool/router RPC read failed or timed out; quote unavailable",
        );
      throw error;
    }
  }
}
