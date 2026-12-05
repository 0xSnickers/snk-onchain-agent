import { Interface } from "ethers";
import {
  classifyEvmSwaps,
  PANCAKE_V2_FACTORY,
} from "../src/modules/watch/watch-evm-swap";
import { WatchEvmAdapter } from "../src/modules/watch/watch-evm.adapter";
import type { WatchRpcProvider } from "../src/modules/watch/watch-rpc.provider";
import type { CollectedEvent } from "../src/modules/watch/watch-adapter";
const owner = "0x" + "1".repeat(40),
  pair = "0x" + "2".repeat(40),
  token0 = "0x" + "3".repeat(40),
  token1 = "0x" + "4".repeat(40),
  other = "0x" + "5".repeat(40);
const hash = "0x" + "a".repeat(64),
  blockHash = "0x" + "b".repeat(64);
const abi = new Interface([
  "event Swap(address indexed sender,uint256 amount0In,uint256 amount1In,uint256 amount0Out,uint256 amount1Out,address indexed to)",
  "event Transfer(address indexed from,address indexed to,uint256 value)",
  "function token0() view returns(address)",
  "function token1() view returns(address)",
  "function getPair(address,address) view returns(address)",
]);
/** Synthetic receipt: official IPancakePair Swap topics=[signature,sender,to];
 * data=[amount0In,amount1In,amount0Out,amount1Out]. Canonical factory checked separately.
 */
function fixture() {
  function log(
    address: string,
    name: string,
    args: (string | bigint)[],
    n: number,
  ) {
    return {
      ...abi.encodeEventLog(abi.getEvent(name)!, args),
      address,
      logIndex: "0x" + n.toString(16),
      blockHash,
      blockNumber: "0x1",
      transactionHash: hash,
    };
  }
  const logs = [
    log(token0, "Transfer", [owner, pair, 100n], 1),
    log(token1, "Transfer", [pair, owner, 200n], 2),
    log(pair, "Swap", [owner, 100n, 0n, 0n, 200n, owner], 3),
  ];
  const receipt = {
    status: "0x1",
    transactionHash: hash,
    blockHash,
    blockNumber: "0x1",
    logs,
  };
  const events: CollectedEvent[] = [
    {
      txHash: hash,
      logIndex: "log:1",
      blockTime: new Date(),
      tokenAddress: token0,
      counterparty: pair,
      amountRaw: "-100",
      direction: "TRANSFER",
      source: "BSC_RPC_ERC20_TRANSFER",
    },
    {
      txHash: hash,
      logIndex: "log:2",
      blockTime: new Date(),
      tokenAddress: token1,
      counterparty: pair,
      amountRaw: "200",
      direction: "TRANSFER",
      source: "BSC_RPC_ERC20_TRANSFER",
    },
  ];
  const read = jest.fn(
    async (
      _chain: string,
      method: string,
      params: unknown[],
    ): Promise<unknown> => {
      if (method === "eth_chainId") return "0x38";
      if (method === "eth_blockNumber") return "0xa4";
      if (method === "eth_getLogs")
        return logs.filter((l) => l.address !== pair);
      if (method === "eth_getBlockByNumber")
        return { hash: blockHash, timestamp: "0x6553f100" };
      if (method === "eth_getTransactionReceipt") return receipt;
      const { to, data } = params[0] as { to: string; data: string };
      if (to === PANCAKE_V2_FACTORY)
        return abi.encodeFunctionResult("getPair", [pair]);
      return data === abi.encodeFunctionData("token0")
        ? abi.encodeFunctionResult("token0", [token0])
        : abi.encodeFunctionResult("token1", [token1]);
    },
  );
  return {
    logs,
    receipt,
    events,
    read,
    rpc: { read } as unknown as WatchRpcProvider,
  };
}
describe("canonical Pancake V2 pool + direct wallet legs", () => {
  it("integrates with existing 64-block-lag adapter without changing event identities or raw quantities", async () => {
    const f = fixture();
    const result = await new WatchEvmAdapter(f.rpc).collect(owner, {});
    expect(
      result.events.map((e) => [
        e.logIndex,
        e.amountRaw,
        e.direction,
        e.source,
      ]),
    ).toEqual([
      ["log:1", "-100", "SELL", "BSC_RPC_PANCAKE_V2_SWAP"],
      ["log:2", "200", "BUY", "BSC_RPC_PANCAKE_V2_SWAP"],
    ]);
    expect(result.cursor).toEqual({ nextBlock: "11", catchingUp: true });
    expect(
      f.read.mock.calls
        .filter((c) => c[1] === "eth_call")
        .every((c) => c[2][1] === "0x1"),
    ).toBe(true);
  });
  it.each([
    "noSwap",
    "notParty",
    "oneLeg",
    "wrongAmount",
    "nft",
    "removed",
    "failed",
    "unregistered",
    "unrelatedTransfer",
  ])("keeps insufficient evidence as transfer: %s", async (variant) => {
    const f = fixture();
    if (variant === "noSwap") f.logs.pop();
    if (variant === "notParty")
      f.logs[2] = {
        ...f.logs[2],
        ...abi.encodeEventLog(abi.getEvent("Swap")!, [
          other,
          100n,
          0n,
          0n,
          200n,
          other,
        ]),
      };
    if (variant === "oneLeg") f.logs.splice(0, 1);
    if (variant === "wrongAmount") f.events[0].amountRaw = "-99";
    if (variant === "nft") f.logs[0].topics.push("0x" + "0".repeat(64));
    if (variant === "removed") Object.assign(f.logs[0], { removed: true });
    if (variant === "failed") f.receipt.status = "0x0";
    if (variant === "unregistered")
      f.read.mockImplementation(async (_c, method, params) => {
        if (method === "eth_getTransactionReceipt") return f.receipt;
        const { to, data } = params[0] as { to: string; data: string };
        return abi.encodeFunctionResult(
          to === PANCAKE_V2_FACTORY
            ? "getPair"
            : data === abi.encodeFunctionData("token0")
              ? "token0"
              : "token1",
          [
            to === PANCAKE_V2_FACTORY
              ? other
              : data === abi.encodeFunctionData("token0")
                ? token0
                : token1,
          ],
        );
      });
    if (variant === "unrelatedTransfer") f.events[1].counterparty = other;
    await classifyEvmSwaps(f.rpc, owner, f.events);
    expect(f.events.every((e) => e.direction === "TRANSFER")).toBe(true);
  });
  it("does not upgrade unrelated same-transaction assets or borrow an earlier swap's transfers", async () => {
    const f = fixture();
    f.events.push({
      ...f.events[1],
      logIndex: "log:4",
      tokenAddress: other,
      counterparty: other,
    });
    await classifyEvmSwaps(f.rpc, owner, f.events);
    expect(f.events.map((e) => e.direction)).toEqual([
      "SELL",
      "BUY",
      "TRANSFER",
    ]);
    const second = fixture();
    second.logs.splice(2, 0, { ...second.logs[2], logIndex: "0x2" });
    await classifyEvmSwaps(second.rpc, owner, second.events);
    expect(second.events.map((e) => e.direction)).toEqual([
      "TRANSFER",
      "TRANSFER",
    ]);
  });
  it("propagates RPC failure and inconsistent block evidence without an empty success", async () => {
    const f = fixture();
    f.read.mockRejectedValueOnce(new Error("test RPC failure"));
    await expect(classifyEvmSwaps(f.rpc, owner, f.events)).rejects.toThrow(
      "test RPC failure",
    );
    await expect(
      classifyEvmSwaps(f.rpc, owner, f.events, new Map([[hash, "different"]])),
    ).rejects.toMatchObject({ code: "WATCH_RPC_DATA_UNAVAILABLE" });
  });
});
