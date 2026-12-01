import type { CollectedEvent } from "./watch-adapter";
import { decimalAmount } from "./watch-adapter";
import { WatchRpcProvider, watchFailure } from "./watch-rpc.provider";

interface AlchemyTransfer {
  blockNum?: string;
  uniqueId?: string;
  hash?: string;
  from?: string;
  to?: string | null;
  asset?: string | null;
  category?: string;
  rawContract?: {
    value?: string | null;
    address?: string | null;
    decimal?: string | null;
  };
  metadata?: {
    blockTimestamp?: string;
  };
}

interface AlchemyTransferPage {
  transfers?: AlchemyTransfer[];
  pageKey?: string;
}

export interface AlchemyRangeResult {
  events: CollectedEvent[];
  lastBlock: bigint;
  truncated: boolean;
}

const hex = (n: bigint) => "0x" + n.toString(16);

function cleanAssetSymbol(asset: string | null | undefined): string | null {
  if (typeof asset !== "string") return null;
  const trimmed = asset.trim();
  if (!trimmed || trimmed.length > 64) return null;
  if ([...trimmed].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
    return null;
  return trimmed;
}

function parseHexQuantity(value: string | null | undefined): bigint | null {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) return null;
  return BigInt(value);
}

function parseDecimals(value: string | null | undefined): number | null {
  const qty = parseHexQuantity(value);
  if (qty === null || qty > 255n) return null;
  return Number(qty);
}

async function fetchSide(
  rpc: WatchRpcProvider,
  address: string,
  from: bigint,
  to: bigint,
  side: "fromAddress" | "toAddress",
  maxPages: number,
): Promise<{ items: AlchemyTransfer[]; truncated: boolean }> {
  const items: AlchemyTransfer[] = [];
  let pageKey: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const params: Record<string, unknown> = {
      fromBlock: hex(from),
      toBlock: hex(to),
      [side]: address,
      category: ["external", "internal", "erc20"],
      withMetadata: true,
      excludeZeroValue: true,
      order: "asc",
      maxCount: "0x3e8",
      ...(pageKey ? { pageKey } : {}),
    };
    const reply = await rpc.read<AlchemyTransferPage>(
      "bsc",
      "alchemy_getAssetTransfers",
      [params],
      10000,
    );
    if (!reply || !Array.isArray(reply.transfers)) throw watchFailure();
    items.push(...reply.transfers);
    if (!reply.pageKey) return { items, truncated: false };
    pageKey = reply.pageKey;
  }
  return { items, truncated: true };
}

interface NetAssetEntry {
  txHash: string;
  blockNum: bigint;
  blockTime: Date;
  tokenAddress: string;
  tokenSymbol: string | null;
  decimals: number | null;
  netRaw: bigint;
  counterparty: string | null;
  source: string;
}

/** Fast Alchemy-indexed BSC transfer collector across arbitrary block ranges.
 * Fetches external (native BNB), internal (router BNB payouts), and ERC-20
 * transfers, aggregates net per-tx asset deltas (handling tax tokens and BNB
 * refunds cleanly). Generic topic-only swap classification is isolated from
 * collection until pool, ABI and wallet-flow evidence is independently verified.
 */
export async function collectEvmAlchemyRange(
  rpc: WatchRpcProvider,
  address: string,
  from: bigint,
  to: bigint,
  maxPages = 4,
): Promise<AlchemyRangeResult> {
  if (from > to) return { events: [], lastBlock: to, truncated: false };
  const owner = address.toLowerCase();
  const [outgoing, incoming] = await Promise.all([
    fetchSide(rpc, owner, from, to, "fromAddress", maxPages),
    fetchSide(rpc, owner, from, to, "toAddress", maxPages),
  ]);
  const truncated = outgoing.truncated || incoming.truncated;
  const seen = new Set<string>();
  const agg = new Map<string, NetAssetEntry>();
  let maxOutBlock = from;
  let maxInBlock = from;

  for (const [isOutgoing, list] of [
    [true, outgoing.items],
    [false, incoming.items],
  ] as const) {
    for (const item of list) {
      if (
        !item ||
        typeof item.hash !== "string" ||
        !/^0x[0-9a-f]{64}$/i.test(item.hash)
      )
        throw watchFailure();
      const blockNum = parseHexQuantity(item.blockNum);
      if (blockNum === null || blockNum < from || blockNum > to)
        throw watchFailure();
      if (isOutgoing && blockNum > maxOutBlock) maxOutBlock = blockNum;
      if (!isOutgoing && blockNum > maxInBlock) maxInBlock = blockNum;

      const sender = item.from?.toLowerCase();
      const receiver = item.to?.toLowerCase();
      if (!sender || !receiver || sender === receiver) continue;
      if (isOutgoing && sender !== owner) continue;
      if (!isOutgoing && receiver !== owner) continue;

      const rawQty = parseHexQuantity(item.rawContract?.value);
      if (rawQty === null || rawQty <= 0n) continue;

      const dedupeKey = item.uniqueId
        ? `${item.uniqueId}:${isOutgoing ? "out" : "in"}`
        : `${item.hash}:${item.category}:${item.rawContract?.address ?? "native"}:${rawQty}:${isOutgoing ? "out" : "in"}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const ts = item.metadata?.blockTimestamp
        ? Date.parse(item.metadata.blockTimestamp)
        : NaN;
      if (!Number.isFinite(ts) || ts <= 0)
        throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");

      const isErc20 = item.category === "erc20";
      let tokenAddress = "native";
      let decimals: number | null = 18;
      let tokenSymbol: string | null = "BNB";
      let source = "BSC_RPC_NATIVE_TRANSFER";

      if (isErc20) {
        const contract = item.rawContract?.address?.toLowerCase();
        if (!contract || !/^0x[0-9a-f]{40}$/.test(contract)) continue;
        tokenAddress = contract;
        decimals = parseDecimals(item.rawContract?.decimal);
        tokenSymbol = cleanAssetSymbol(item.asset);
        source = "BSC_RPC_ERC20_TRANSFER";
      } else if (item.category !== "external" && item.category !== "internal") {
        continue;
      }

      const txHash = item.hash.toLowerCase();
      const key = `${txHash}:${tokenAddress}`;
      const signed = isOutgoing ? -rawQty : rawQty;
      const existing = agg.get(key);
      if (existing) {
        existing.netRaw += signed;
        if (existing.decimals === null && decimals !== null)
          existing.decimals = decimals;
        if (!existing.tokenSymbol && tokenSymbol)
          existing.tokenSymbol = tokenSymbol;
      } else {
        agg.set(key, {
          txHash,
          blockNum,
          blockTime: new Date(ts),
          tokenAddress,
          tokenSymbol,
          decimals,
          netRaw: signed,
          counterparty: isOutgoing ? receiver : sender,
          source,
        });
      }
    }
  }

  // When truncated on either side, cut off before the earliest truncated boundary block
  // so neither outgoing nor incoming transfers are skipped on the next tick.
  let safeCutoff = to;
  if (outgoing.truncated) {
    const outBound = maxOutBlock > from ? maxOutBlock - 1n : maxOutBlock;
    if (outBound < safeCutoff) safeCutoff = outBound;
  }
  if (incoming.truncated) {
    const inBound = maxInBlock > from ? maxInBlock - 1n : maxInBlock;
    if (inBound < safeCutoff) safeCutoff = inBound;
  }
  const events: CollectedEvent[] = [];
  for (const entry of agg.values()) {
    if (entry.netRaw === 0n) continue;
    if (truncated && entry.blockNum > safeCutoff) continue;
    const event: CollectedEvent = {
      txHash: entry.txHash,
      logIndex:
        entry.tokenAddress === "native"
          ? "native"
          : `token:${entry.tokenAddress}`,
      blockTime: entry.blockTime,
      direction: "TRANSFER",
      tokenAddress: entry.tokenAddress,
      tokenSymbol: entry.tokenSymbol,
      tokenName: entry.tokenAddress === "native" ? "BNB" : null,
      imageUrl: null,
      amountRaw: entry.netRaw.toString(),
      amountUi:
        entry.decimals !== null
          ? decimalAmount(entry.netRaw, entry.decimals)
          : null,
      valueUsd: null,
      counterparty: entry.counterparty,
      source: entry.source,
    };
    events.push(event);
  }

  return { events, lastBlock: safeCutoff, truncated };
}
