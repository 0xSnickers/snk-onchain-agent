import { Injectable } from "@nestjs/common";
import { Interface } from "ethers";
import {
  PANCAKE_ROUTER,
  units,
  quoteUnavailable,
} from "./pancake-quote.provider";
import type { MarketUnsignedRoute } from "../../../../packages/contracts/src/market-swap";

// Official IPancakeRouter01 ABI:
// https://github.com/pancakeswap/pancake-swap-periphery/blob/master/contracts/interfaces/IPancakeRouter01.sol
export const SWAP_ABI = new Interface([
  "function swapExactETHForTokens(uint256,address[],address,uint256) payable returns (uint256[])",
  "function swapExactTokensForTokens(uint256,uint256,address[],address,uint256) returns (uint256[])",
]);
@Injectable()
export class MarketUnsignedRouteProvider {
  bsc(
    payAsset: string,
    input: bigint,
    minOut: bigint,
    tokenDecimals: number,
    path: string[],
    expiresAt: number,
    recipient: string,
  ): MarketUnsignedRoute {
    const deadline = Math.floor(expiresAt / 1000);
    const native = payAsset === "BNB";
    return {
      available: true,
      chain: "bsc",
      kind: "EVM_CALL",
      to: PANCAKE_ROUTER,
      valueWei: native ? input.toString() : "0",
      data: SWAP_ABI.encodeFunctionData(
        native ? "swapExactETHForTokens" : "swapExactTokensForTokens",
        native
          ? [minOut, path, recipient, deadline]
          : [input, minOut, path, recipient, deadline],
      ),
      minOutAmount: units(minOut, tokenDecimals),
      minOutAmountRaw: minOut.toString(),
      deadline,
      recipient,
      warning:
        "Unsigned draft only. Gas and transfer taxes are unknown; standard Router calls may revert for transfer-tax tokens." +
        (native
          ? " Reserve BNB for gas; gas has not been estimated."
          : ` USDT requires sufficient allowance with spender=${PANCAKE_ROUTER}; this app does not send approve.`),
    };
  }
  lifi(
    transaction: LifiTransaction | undefined,
    recipient: string,
    minOut: bigint,
    decimals: number,
    expiresAt: number,
    warning: string,
  ): MarketUnsignedRoute {
    const tx = transaction;
    if (
      !tx ||
      !evmAddress(tx.to) ||
      typeof tx.data !== "string" ||
      !/^0x(?:[a-f0-9]{2}){4,}$/i.test(tx.data) ||
      (tx.chainId != null &&
        ![56, "56", "0x38"].includes(tx.chainId as string | number)) ||
      (tx.from != null &&
        (!evmAddress(tx.from) ||
          tx.from.toLowerCase() !== recipient.toLowerCase())) ||
      typeof tx.value !== "string" ||
      !/^(?:0x[0-9a-f]{1,64}|0|[1-9]\d{0,77})$/i.test(tx.value) ||
      BigInt(tx.value) >= 1n << 256n
    )
      throw quoteUnavailable(
        "Li.Fi missing or invalid transactionRequest (to/data/value/chain/from)",
      );
    return {
      available: true,
      chain: "bsc",
      kind: "EVM_CALL",
      to: tx.to,
      data: tx.data,
      valueWei: BigInt(tx.value).toString(),
      recipient,
      deadline: Math.floor(expiresAt / 1000),
      minOutAmount: units(minOut, decimals),
      minOutAmountRaw: minOut.toString(),
      warning,
    };
  }
  solana(recipient: string): MarketUnsignedRoute {
    return {
      available: false,
      chain: "solana",
      kind: "UNAVAILABLE",
      transactionBase64: null,
      recipient,
      reason: "SOLANA_UNSIGNED_ROUTE_UNAVAILABLE",
      warning:
        "Read-only quote only; no Solana unsigned transaction is built and no signed transaction is available.",
    };
  }
}

export interface LifiTransaction {
  to?: unknown;
  data?: unknown;
  value?: unknown;
  chainId?: unknown;
  from?: unknown;
}
export function evmAddress(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^0x[0-9a-f]{40}$/i.test(value) &&
    !/^0x0{40}$/i.test(value)
  );
}
