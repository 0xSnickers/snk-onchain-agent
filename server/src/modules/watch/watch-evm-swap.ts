import { Interface } from "ethers";
import type { CollectedEvent } from "./watch-adapter";
import { WatchRpcProvider, watchFailure } from "./watch-rpc.provider";

export const PANCAKE_V2_FACTORY = "0xca143ce32fe78f1f7019d7d551a6402fc5350c73";
const abi = new Interface([
  "event Swap(address indexed sender,uint256 amount0In,uint256 amount1In,uint256 amount0Out,uint256 amount1Out,address indexed to)",
  "event Transfer(address indexed from,address indexed to,uint256 value)",
  "function token0() view returns(address)",
  "function token1() view returns(address)",
  "function getPair(address,address) view returns(address)",
]);
const SWAP = abi.getEvent("Swap")!.topicHash;
const TRANSFER = abi.getEvent("Transfer")!.topicHash;
interface ReceiptLog {
  address: string;
  topics: string[];
  data: string;
  logIndex: string;
  removed?: boolean;
}
interface Receipt {
  status: string;
  transactionHash: string;
  blockHash: string;
  blockNumber: string;
  logs: ReceiptLog[];
}
function parsed(log: ReceiptLog, topic: string, words: number) {
  if (
    log.removed ||
    log.topics.length !== 3 ||
    log.topics[0]?.toLowerCase() !== topic ||
    !new RegExp(`^0x[0-9a-f]{${words * 64}}$`, "i").test(log.data)
  )
    return null;
  try {
    return abi.parseLog(log);
  } catch {
    return null;
  }
}
/** PancakeSwap IPancakePair Swap: topics=[signature,sender,to], data=4 uint256.
 * https://github.com/pancakeswap/pancake-smart-contracts/blob/master/projects/exchange-protocol/contracts/interfaces/IPancakePair.sol
 * Only direct token-token swaps are supported. Verify the pool in the canonical BSC
 * factory at the receipt block, and exact wallet->pool + pool->wallet Transfer logs
 * belonging to this swap interval. A router address/topic alone is never proof.
 * Enrichment is capped at 4 candidate receipts and 1 pool check per existing window.
 */
export async function classifyEvmSwaps(
  rpc: WatchRpcProvider,
  owner: string,
  events: CollectedEvent[],
  blocks?: Map<string, string>,
) {
  owner = owner.toLowerCase();
  const pools = new Map<string, string[] | null>();
  const hashes = [...new Set(events.map((e) => e.txHash))]
    .filter((hash) => {
      const local = events.filter((e) => e.txHash === hash);
      return local.some(
        (a) =>
          BigInt(a.amountRaw ?? "0") < 0n &&
          local.some(
            (b) =>
              BigInt(b.amountRaw ?? "0") > 0n &&
              a.tokenAddress !== b.tokenAddress &&
              a.counterparty === b.counterparty,
          ),
      );
    })
    .slice(0, 4);
  for (const hash of hashes) {
    const receipt = await rpc.read<Receipt | null>(
      "bsc",
      "eth_getTransactionReceipt",
      [hash],
    );
    if (!receipt) throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
    if (
      receipt.transactionHash?.toLowerCase() !== hash ||
      !Array.isArray(receipt.logs) ||
      receipt.logs.length > 4000 ||
      !/^0x[0-9a-f]{64}$/i.test(receipt.blockHash) ||
      !/^0x[0-9a-f]+$/i.test(receipt.blockNumber)
    )
      throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
    if (blocks && blocks.get(hash) !== receipt.blockHash)
      throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
    if (receipt.status !== "0x1") continue;
    const local = events.filter((e) => e.txHash === hash);
    const previousSwap = new Map<string, bigint>();
    const used = new Set<string>();
    const swaps = receipt.logs.filter((l) => parsed(l, SWAP, 4));
    for (const log of swaps) {
      const pair = log.address.toLowerCase();
      if (
        !/^0x[0-9a-f]{40}$/.test(pair) ||
        !/^0x[0-9a-f]+$/i.test(log.logIndex)
      )
        continue;
      const index = BigInt(log.logIndex),
        start = previousSwap.get(pair) ?? -1n;
      previousSwap.set(pair, index);
      const swap = parsed(log, SWAP, 4)!;
      if (swap.args.to.toLowerCase() !== owner) continue;
      const amounts = [0, 1, 2, 3].map((n) => swap.args[n + 1] as bigint);
      const input =
        amounts[0] > 0n && amounts[1] === 0n
          ? 0
          : amounts[1] > 0n && amounts[0] === 0n
            ? 1
            : -1;
      if (input < 0 || amounts[2 + input] !== 0n || amounts[3 - input] <= 0n)
        continue;
      // Only candidates with both direct wallet legs
      // are probed; non-target pools resolve to null via the canonical getPair registry.
      const transfers = receipt.logs.filter(
        (l) =>
          /^0x[0-9a-f]+$/i.test(l.logIndex) &&
          BigInt(l.logIndex) > start &&
          BigInt(l.logIndex) < index &&
          parsed(l, TRANSFER, 1),
      );
      const direct = transfers.filter((l) => {
        const args = parsed(l, TRANSFER, 1)!.args;
        const from = args.from.toLowerCase(),
          to = args.to.toLowerCase();
        return (
          from !== to &&
          ((from === owner && to === pair) || (from === pair && to === owner))
        );
      });
      if (direct.length < 2) continue;
      if (!pools.has(pair)) {
        if (pools.size >= 1) continue;
        async function call(to: string, name: string, args: string[] = []) {
          const data = await rpc.read<string>("bsc", "eth_call", [
            { to, data: abi.encodeFunctionData(name, args) },
            receipt!.blockNumber,
          ]);
          // Unsupported ABI is an undecodable pool, not fabricated successful decoding.
          if (!/^0x0{24}[0-9a-f]{40}$/i.test(data)) return null;
          return (
            abi.decodeFunctionResult(name, data)[0] as string
          ).toLowerCase();
        }
        const token0 = await call(pair, "token0"),
          token1 = await call(pair, "token1");
        const registered =
          token0 && token1 && token0 !== token1
            ? await call(PANCAKE_V2_FACTORY, "getPair", [token0, token1])
            : null;
        pools.set(pair, registered === pair ? [token0!, token1!] : null);
      }
      const tokens = pools.get(pair);
      if (!tokens) continue;
      const legs: {
        event: CollectedEvent;
        key: string;
        direction: "BUY" | "SELL";
      }[] = [];
      for (const side of [input, 1 - input]) {
        const incoming = side !== input;
        const amount = amounts[(incoming ? 2 : 0) + side];
        const matching = direct.filter((l) => {
          const a = parsed(l, TRANSFER, 1)!.args;
          return (
            l.address.toLowerCase() === tokens[side] &&
            a.value === amount &&
            a.from.toLowerCase() === (incoming ? pair : owner) &&
            a.to.toLowerCase() === (incoming ? owner : pair)
          );
        });
        if (matching.length !== 1) continue;
        const key = "log:" + BigInt(matching[0].logIndex).toString();
        const raw = (incoming ? amount : -amount).toString();
        const event = local.find(
          (e) =>
            e.logIndex === key &&
            e.tokenAddress === tokens[side] &&
            e.amountRaw === raw &&
            e.counterparty === pair,
        );
        if (event && !used.has(key))
          legs.push({ event, key, direction: incoming ? "BUY" : "SELL" });
      }
      if (legs.length !== 2) continue;
      for (const leg of legs) {
        used.add(leg.key);
        leg.event.direction = leg.direction;
        leg.event.source = "BSC_RPC_PANCAKE_V2_SWAP";
      }
    }
  }
}
