import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { CollectionResult } from "./watch-adapter";
import { WatchRpcProvider, watchFailure } from "./watch-rpc.provider";

import { classifyEvmSwaps } from "./watch-evm-swap";
import { collectEvmAlchemyRange } from "./watch-evm-alchemy";

const TRANSFER =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
interface TransferLog {
  address: string;
  topics: string[];
  data: string;
  transactionHash: string;
  logIndex: string;
  blockNumber: string;
  blockHash: string;
  removed?: boolean;
}
const hex = (n: bigint) => "0x" + n.toString(16);
function quantity(value: string) {
  if (!/^0x[0-9a-f]+$/i.test(value)) throw watchFailure();
  return BigInt(value);
}
@Injectable()
export class WatchEvmAdapter {
  constructor(private readonly rpc: WatchRpcProvider) {}
  async collect(
    address: string,
    cursor: Prisma.JsonValue,
  ): Promise<CollectionResult> {
    if ((await this.rpc.read<string>("bsc", "eth_chainId", [])) !== "0x38")
      throw watchFailure("WATCH_RPC_CHAIN_MISMATCH");
    const latest = quantity(
      await this.rpc.read<string>("bsc", "eth_blockNumber", []),
    );
    const safe = latest > 64n ? latest - 64n : 0n;
    const state = (cursor ?? {}) as { nextBlock?: string };
    const useAlchemy = Boolean(this.rpc.supportsAlchemy?.("bsc"));
    const bootstrapSpan = useAlchemy ? 1999n : 99n;
    const from = state.nextBlock
      ? BigInt(state.nextBlock)
      : safe > bootstrapSpan
        ? safe - bootstrapSpan
        : 0n;
    if (from > safe)
      return {
        events: [],
        cursor: { nextBlock: from.toString() },
        catchUp: false,
      };
    if (useAlchemy) {
      const targetTo = from + 4999n < safe ? from + 4999n : safe;
      const res = await collectEvmAlchemyRange(this.rpc, address, from, targetTo);
      const nextBlock = res.truncated ? res.lastBlock + 1n : targetTo + 1n;
      const catchUp = res.truncated || targetTo < safe;
      return {
        events: res.events,
        cursor: { nextBlock: nextBlock.toString(), catchingUp: catchUp },
        catchUp,
      };
    }
    const to = from + 9n < safe ? from + 9n : safe;
    const events = await this.collectRange(address, from, to);
    return {
      events,
      cursor: { nextBlock: (to + 1n).toString(), catchingUp: to < safe },
      catchUp: to < safe,
    };
  }
  async collectRange(address: string, from: bigint, to: bigint) {
    const topic = "0x" + address.slice(2).toLowerCase().padStart(64, "0");
    const logs: TransferLog[] = [];
    // Address topic filters only: never download blocks or perform a full-chain scan.
    for (const topics of [
      [TRANSFER, topic],
      [TRANSFER, null, topic],
    ]) {
      const page = await this.rpc.read<TransferLog[]>("bsc", "eth_getLogs", [
        { fromBlock: hex(from), toBlock: hex(to), topics },
      ]);
      if (!Array.isArray(page) || page.length > 1000) throw watchFailure();
      logs.push(...page);
    }
    const times = new Map<string, { hash: string; time: Date }>();
    const events: CollectionResult["events"] = [];
    const seen = new Set<string>();
    for (const log of logs) {
      // ERC721 shares the Transfer topic but has four topics and no fungible amount.
      if (log.removed || log.topics.length !== 3) continue;
      if (
        !/^0x[0-9a-f]{64}$/i.test(log.data) ||
        !/^0x[0-9a-f]{40}$/i.test(log.address) ||
        !/^0x[0-9a-f]{64}$/i.test(log.transactionHash) ||
        log.topics[0] !== TRANSFER ||
        log.topics.slice(1).some((t) => !/^0x[0-9a-f]{64}$/i.test(t))
      )
        throw watchFailure();
      const height = quantity(log.blockNumber);
      if (height < from || height > to) throw watchFailure();
      const sender = "0x" + log.topics[1].slice(-40).toLowerCase();
      const receiver = "0x" + log.topics[2].slice(-40).toLowerCase();
      if (
        sender !== address.toLowerCase() &&
        receiver !== address.toLowerCase()
      )
        throw watchFailure();
      const logIndex = "log:" + quantity(log.logIndex).toString();
      const key = log.transactionHash + ":" + logIndex;
      if (seen.has(key) || sender === receiver) continue;
      seen.add(key);
      if (!times.has(log.blockNumber)) {
        const block = await this.rpc.read<{
          hash: string;
          timestamp: string;
        } | null>("bsc", "eth_getBlockByNumber", [log.blockNumber, false]);
        if (!block) throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
        const seconds = quantity(block.timestamp);
        if (seconds > 8640000000000n || seconds === 0n) throw watchFailure();
        times.set(log.blockNumber, {
          hash: block.hash,
          time: new Date(Number(seconds) * 1000),
        });
      }
      const block = times.get(log.blockNumber)!;
      if (block.hash !== log.blockHash)
        throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
      const raw =
        BigInt(log.data) * (sender === address.toLowerCase() ? -1n : 1n);
      if (raw === 0n) continue;
      events.push({
        txHash: log.transactionHash.toLowerCase(),
        logIndex,
        blockTime: block.time,
        direction: "TRANSFER",
        tokenAddress: log.address.toLowerCase(),
        tokenSymbol: null,
        tokenName: null,
        imageUrl: null,
        amountRaw: raw.toString(),
        amountUi: null,
        valueUsd: null,
        counterparty: sender === address.toLowerCase() ? receiver : sender,
        source: "BSC_RPC_ERC20_TRANSFER",
      });
    }
    await classifyEvmSwaps(
      this.rpc,
      address,
      events,
      new Map(logs.map((l) => [l.transactionHash.toLowerCase(), l.blockHash])),
    );
    return events;
  }

}
