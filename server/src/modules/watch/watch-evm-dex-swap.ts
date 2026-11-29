import type { CollectedEvent } from "./watch-adapter";
import { decimalAmount } from "./watch-adapter";
import { WatchRpcProvider, watchFailure } from "./watch-rpc.provider";
import { quotePrice } from "./watch-trade-details";

export const BSC_WBNB = "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c";
export const BSC_USDT = "0x55d398326f99059ff775485246999027b3197955";
export const BSC_USDC = "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d";
export const BSC_USD1 = "0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d";
export const BSC_FDUSD = "0xc5f0f7b66765f6c80f5ff732ef858d25a1462e4b";
export const BSC_BUSD = "0xe9e7cea3dedca5984780bafc599bd69add087d56";

const QUOTE_PRIORITY: readonly { address: string; symbol: string; decimals: number }[] = [
  { address: "native", symbol: "BNB", decimals: 18 },
  { address: BSC_WBNB, symbol: "WBNB", decimals: 18 },
  { address: BSC_USDT, symbol: "USDT", decimals: 18 },
  { address: BSC_USDC, symbol: "USDC", decimals: 18 },
  { address: BSC_USD1, symbol: "USD1", decimals: 18 },
  { address: BSC_FDUSD, symbol: "FDUSD", decimals: 18 },
  { address: BSC_BUSD, symbol: "BUSD", decimals: 18 },
];

const QUOTE_BY_ADDRESS = new Map(
  QUOTE_PRIORITY.map((q, rank) => [q.address, { ...q, rank }]),
);

/** Canonical EVM DEX & BSC launchpad swap event topic0 hashes. */
export const KNOWN_EVM_SWAP_TOPICS = new Set<string>([
  // Uniswap V2 / PancakeSwap V2 / Biswap / ApeSwap Swap(address,uint256,uint256,uint256,uint256,address)
  "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822",
  // PancakeSwap V3 Swap(address,address,int256,int256,uint160,uint128,int24,uint128,uint128)
  "0x19b47279256b2a23a1665c810c8d55a1758940ee09377d4f8d26497a3577dc83",
  // Uniswap V3 / Algebra / Thena V3 Swap(address,address,int256,int256,uint160,uint128,int24)
  "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67",
  // Uniswap V4 / PancakeSwap Infinity Swap
  "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f",
  "0x1b3d0d542423d0a7f6d9d5f90c2053f06e9be54cf99a742f922dc13bc7501153",
  // Four.meme TokenPurchase / TokenPurchaseV2 / TokenSale
  "0x7a53080ba414158be7ec69b987b5fb7d07dee101fe85488f0853ae16239d0bde",
  "0x7db52723a3b2cdd6164364b3b766e65e540d7be48ffa89582956d8eaebe62942",
  "0x0a5575b3648bae2210cee56bf33254cc1ddfbc7bf637c0af2ac18b14fb1bae19",
  // Flap.sh Portal TokenBought / TokenBoughtV2 / TokenSold
  "0x504e7f360b2e5fe33cbaaae4c593bc55305328341bf79009e43e0e3b7f699603",
  "0xa800a2038683844fac66747f771bfdfae862eb28b16bcfa387afa9fbacce8ff7",
  // BSC Launchpad (0xcfc25b0a...) TokenBought / TokenSold
  "0xec36bf571f136799e8dc0b0b8bea4b04d8bd3d43de838aab0d5fc21d4cbfc455",
  "0x8113d738abdcb6b38357e9d53a54a7157861a09031b453651f0fe7fe151f59df",
  // Curve / Pancake StableSwap TokenExchange
  "0x8b3e96f2b889fa771c53c981b40daf005f63f637f1869f707052d15a3dd97140",
  "0xb2e76ae99761dc136e598d4a629bb347eccb9532a5f8bbd72c18467c3c34cc98",
  // WooFi WooSwap / Kyber Elastic Swap / DODO DODOSwap
  "0x0e8e403c2d36126272b08c75823e988381d9dc47f2f0a9a080d95f891d95c469",
  "0xcf583bb0c569eb967f806b11601c4cb93c10310485c67add5f8362c2f212321f",
  "0xc2c0245e056d5fb095f04cd6373bc770802ebd1e6c918eb78fdef843cdb37b0f",
]);

interface ReceiptLog {
  address?: string;
  topics?: string[];
  removed?: boolean;
}

interface TxReceipt {
  status?: string;
  transactionHash?: string;
  logs?: ReceiptLog[];
}

function inferDecimals(event: CollectedEvent): number | null {
  const known = QUOTE_BY_ADDRESS.get(event.tokenAddress.toLowerCase());
  if (known) return known.decimals;
  if (!event.amountUi) return null;
  const dot = event.amountUi.indexOf(".");
  return dot === -1 ? 0 : event.amountUi.length - dot - 1;
}

function absBigInt(raw: string | null | undefined): bigint {
  if (!raw || !/^-?\d+$/.test(raw)) return 0n;
  const value = BigInt(raw);
  return value < 0n ? -value : value;
}

function isPureWrapPair(outEvents: CollectedEvent[], inEvents: CollectedEvent[]): boolean {
  if (outEvents.length !== 1 || inEvents.length !== 1) return false;
  const pair = new Set([
    outEvents[0].tokenAddress.toLowerCase(),
    inEvents[0].tokenAddress.toLowerCase(),
  ]);
  return pair.size === 2 && pair.has("native") && pair.has(BSC_WBNB);
}

function isSubMilliTokenDust(
  event: CollectedEvent,
  decimalsByEvent?: Map<CollectedEvent, number>,
): boolean {
  const dec = decimalsByEvent?.get(event) ?? inferDecimals(event);
  if (dec === null || dec < 3) return false;
  return absBigInt(event.amountRaw) * 1000n < 10n ** BigInt(dec);
}

function selectPair(
  outEvents: CollectedEvent[],
  inEvents: CollectedEvent[],
  decimalsByEvent?: Map<CollectedEvent, number>,
): { quote: CollectedEvent; base: CollectedEvent } | null {
  let outs = outEvents;
  let ins = inEvents;
  // Multi-hop DEX routers can refund tiny intermediate-hop rounding dust (< 0.001 token)
  // alongside the real bought token. When the opposite side is a single known quote asset,
  // ignore sub-0.001 dust legs if exactly one non-dust token remains.
  if (
    outs.length === 1 &&
    QUOTE_BY_ADDRESS.has(outs[0].tokenAddress.toLowerCase()) &&
    ins.length > 1
  ) {
    const nonDust = ins.filter((e) => !isSubMilliTokenDust(e, decimalsByEvent));
    if (nonDust.length === 1) ins = nonDust;
  } else if (
    ins.length === 1 &&
    QUOTE_BY_ADDRESS.has(ins[0].tokenAddress.toLowerCase()) &&
    outs.length > 1
  ) {
    const nonDust = outs.filter((e) => !isSubMilliTokenDust(e, decimalsByEvent));
    if (nonDust.length === 1) outs = nonDust;
  }
  if (outs.length !== 1 || ins.length !== 1) return null;
  const out = outs[0];
  const incoming = ins[0];
  if (out.tokenAddress.toLowerCase() === incoming.tokenAddress.toLowerCase()) {
    return null;
  }
  const outRank = QUOTE_BY_ADDRESS.get(out.tokenAddress.toLowerCase())?.rank;
  const inRank = QUOTE_BY_ADDRESS.get(incoming.tokenAddress.toLowerCase())?.rank;
  if (outRank !== undefined && (inRank === undefined || outRank < inRank)) {
    return { quote: out, base: incoming };
  }
  if (inRank !== undefined && (outRank === undefined || inRank < outRank)) {
    return { quote: incoming, base: out };
  }
  // Token-to-token swap without a known quote token: treat outgoing as quote.
  return { quote: out, base: incoming };
}

function symbolFor(event: CollectedEvent): string | null {
  const known = QUOTE_BY_ADDRESS.get(event.tokenAddress.toLowerCase());
  if (known) return known.symbol;
  return event.tokenSymbol ?? null;
}

function applyPairDetails(
  leg: CollectedEvent,
  counter: CollectedEvent,
  direction: "BUY" | "SELL",
  legDec: number | null,
  counterDec: number | null,
) {
  leg.direction = direction;
  leg.source = "BSC_RPC_DEX_SWAP";
  const legRaw = absBigInt(leg.amountRaw);
  const counterRaw = absBigInt(counter.amountRaw);
  if (
    legDec === null ||
    counterDec === null ||
    legRaw <= 0n ||
    counterRaw <= 0n
  ) {
    return;
  }
  leg.tradeId = "bsc-dex:0";
  leg.tradeAmountUi = decimalAmount(legRaw, legDec);
  leg.quoteTokenAddress = counter.tokenAddress;
  leg.quoteTokenSymbol = symbolFor(counter);
  leg.quoteAmountUi = decimalAmount(counterRaw, counterDec);
  leg.priceQuote = quotePrice(legRaw, legDec, counterRaw, counterDec);
}

/** Layer-2 BSC DEX & multi-hop router swap decoder.
 * Requires both:
 * 1. Net wallet movement of distinct outbound and inbound assets (excluding pure BNB/WBNB wrap).
 * 2. Confirmed receipt (`status === "0x1"`) containing a canonical DEX/launchpad swap event log.
 * Pure transfers, airdrops, failed txs, and wrap/unwraps remain TRANSFER.
 */
export async function classifyEvmDexSwaps(
  rpc: WatchRpcProvider,
  events: CollectedEvent[],
  decimalsByEvent?: Map<CollectedEvent, number>,
): Promise<void> {
  const byTx = new Map<string, CollectedEvent[]>();
  for (const e of events) {
    if (e.direction === "BUY" || e.direction === "SELL") continue;
    const list = byTx.get(e.txHash) ?? [];
    list.push(e);
    byTx.set(e.txHash, list);
  }

  const candidates: {
    hash: string;
    outEvents: CollectedEvent[];
    inEvents: CollectedEvent[];
  }[] = [];
  for (const [hash, txEvents] of byTx) {
    const outEvents = txEvents.filter((e) => BigInt(e.amountRaw ?? "0") < 0n);
    const inEvents = txEvents.filter((e) => BigInt(e.amountRaw ?? "0") > 0n);
    if (!outEvents.length || !inEvents.length) continue;
    if (isPureWrapPair(outEvents, inEvents)) continue;
    if (!selectPair(outEvents, inEvents, decimalsByEvent)) continue;
    candidates.push({ hash, outEvents, inEvents });
  }
  if (!candidates.length) return;

  const receipts =
    typeof rpc.readBatch === "function"
      ? await rpc.readBatch<TxReceipt | null>(
          "bsc",
          candidates.map((c) => ({
            method: "eth_getTransactionReceipt",
            params: [c.hash],
          })),
        )
      : await Promise.all(
          candidates.map((c) =>
            rpc.read<TxReceipt | null>("bsc", "eth_getTransactionReceipt", [
              c.hash,
            ]),
          ),
        );

  for (let i = 0; i < candidates.length; i++) {
    const { hash, outEvents, inEvents } = candidates[i];
    const receipt = receipts[i];
    if (
      !receipt ||
      receipt.transactionHash?.toLowerCase() !== hash ||
      !Array.isArray(receipt.logs)
    ) {
      throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
    }
    if (receipt.status !== "0x1") continue;
    const hasSwapLog = receipt.logs.some(
      (log) =>
        !log.removed &&
        Array.isArray(log.topics) &&
        typeof log.topics[0] === "string" &&
        KNOWN_EVM_SWAP_TOPICS.has(log.topics[0].toLowerCase()),
    );
    if (!hasSwapLog) continue;

    const pair = selectPair(outEvents, inEvents, decimalsByEvent);
    if (!pair) continue;
    const { base, quote } = pair;
    const baseDir: "BUY" | "SELL" =
      BigInt(base.amountRaw ?? "0") > 0n ? "BUY" : "SELL";
    const quoteDir: "BUY" | "SELL" = baseDir === "BUY" ? "SELL" : "BUY";
    const baseDec = decimalsByEvent?.get(base) ?? inferDecimals(base);
    const quoteDec = decimalsByEvent?.get(quote) ?? inferDecimals(quote);

    applyPairDetails(base, quote, baseDir, baseDec, quoteDec);
    applyPairDetails(quote, base, quoteDir, quoteDec, baseDec);
  }
}
