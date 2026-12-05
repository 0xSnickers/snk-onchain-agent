import { AppError } from "../../common/http";
import { object } from "../../common/safe-data";
import { parseUnits } from "ethers";
import type {
  BawMarketQuote,
  MarketSwapRequest,
} from "../../../../packages/contracts/src/market-swap";

export function bawQuote(
  value: unknown,
  input: MarketSwapRequest,
  fromToken: string,
): BawMarketQuote {
  const d = object(value);
  if (
    typeof d.fromCoinAmount !== "string" ||
    typeof d.toCoinAmount !== "string" ||
    !/^\d{1,18}(?:\.\d{1,36})?$/.test(d.toCoinAmount) ||
    !/[1-9]/.test(d.toCoinAmount)
  )
    throw new AppError(
      "QUOTE_UNAVAILABLE",
      "baw did not return usable quote amounts",
      409,
    );
  try {
    const decimals = input.chain === "solana" ? 9 : 18;
    if (
      parseUnits(d.fromCoinAmount, decimals) !==
      parseUnits(input.amount, decimals)
    )
      throw new Error();
  } catch {
    throw new AppError(
      "QUOTE_UNAVAILABLE",
      "baw quote input amount differs from the confirmation",
      409,
    );
  }
  const now = Date.now();
  return {
    source: "BINANCE_AGENTIC_WALLET",
    chain: input.chain,
    fromToken,
    tokenAddress: input.tokenAddress,
    payAsset: input.payAsset,
    payAmount: input.amount,
    outAmount: d.toCoinAmount,
    slippage: input.slippage ?? "0.5",
    fetchedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 15000).toISOString(),
  };
}
