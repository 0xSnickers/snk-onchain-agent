import { LIFI_NATIVE } from "../src/modules/market/lifi-quote.provider";
import { TOKEN, RECIPIENT } from "./market-token-quote.fixture";
export const LIFI_ROUTER = "0x" + "34".repeat(20);
export const LIFI_DATA = "0x12345678abcdef00";
export const base = {
  chain: "bsc",
  tokenAddress: TOKEN,
  payAsset: "BNB",
  amount: "0.001",
  slippage: "0.5",
} as const;
export function lifiQuote(out = "223456789") {
  return {
    tool: "fly",
    action: {
      fromChainId: 56,
      toChainId: 56,
      fromToken: { address: LIFI_NATIVE, chainId: 56, decimals: 18 },
      toToken: { address: TOKEN, chainId: 56, decimals: 6 },
      fromAmount: "1000000000000000",
      slippage: 0.005,
      fromAddress: RECIPIENT,
      toAddress: RECIPIENT,
    },
    estimate: {
      fromAmount: "1000000000000000",
      toAmount: out,
      toAmountMin: "100000000",
      approvalAddress: LIFI_ROUTER,
    },
    transactionRequest: {
      to: LIFI_ROUTER,
      data: LIFI_DATA,
      value: "0x38d7ea4c68000",
      from: RECIPIENT,
      chainId: 56,
    },
  };
}
export const lifiCalls = (
  f: ReturnType<typeof import("./market-token-quote.fixture").fixture>,
) =>
  f.json.mock.calls.filter(([url]) =>
    url.startsWith("https://li.quest/v1/quote?"),
  );
