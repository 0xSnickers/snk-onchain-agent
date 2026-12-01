import { WatchEvmAdapter } from "../src/modules/watch/watch-evm.adapter";
import { WatchRpcProvider } from "../src/modules/watch/watch-rpc.provider";
const address = "0x" + "1".repeat(40),
  other = "0x" + "2".repeat(40);
const topic = (value: string) => "0x" + value.slice(2).padStart(64, "0");
const transfer =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const log = {
  address: "0x" + "3".repeat(40),
  topics: [transfer, topic(address), topic(other)],
  data: "0x" + "f".repeat(64),
  transactionHash: "0x" + "4".repeat(64),
  logIndex: "0x1",
  blockNumber: "0x1",
  blockHash: "0xhash",
};
function fixture() {
  const read = jest.fn(
    async (
      _chain: string,
      method: string,
      ...params: unknown[]
    ): Promise<unknown> => {
      void params;
      if (method === "eth_chainId") return "0x38";
      if (method === "eth_blockNumber") return "0xa4";
      if (method === "eth_getLogs")
        return [
          log,
          { ...log, topics: [...log.topics, topic(other)], data: "0x" },
        ];
      if (method === "eth_getBlockByNumber")
        return { timestamp: "0x6553f100", hash: log.blockHash };
    },
  );
  return {
    read,
    adapter: new WatchEvmAdapter({ read } as unknown as WatchRpcProvider),
  };
}
describe("BSC watched-address RPC adapter", () => {
  it("uses only address-topic filtered bounded windows, dedupes logs and skips NFTs", async () => {
    const { adapter, read } = fixture();
    const result = await adapter.collect(address, {});
    expect(result.events).toEqual([
      expect.objectContaining({
        direction: "TRANSFER",
        source: "BSC_RPC_ERC20_TRANSFER",
        amountRaw: (-BigInt(log.data)).toString(),
        amountUi: null,
      }),
    ]);
    expect(result.cursor).toEqual({ nextBlock: "11", catchingUp: true });
    const calls = read.mock.calls.filter((c) => c[1] === "eth_getLogs");
    expect(calls.map((c) => c[2])).toEqual([
      [
        {
          fromBlock: "0x1",
          toBlock: "0xa",
          topics: [transfer, topic(address)],
        },
      ],
      [
        {
          fromBlock: "0x1",
          toBlock: "0xa",
          topics: [transfer, null, topic(address)],
        },
      ],
    ]);
  });
  it("detects mainnet mismatch and inconsistent block evidence before advancing", async () => {
    const { adapter, read } = fixture();
    read.mockImplementationOnce(async () => "0x1");
    await expect(adapter.collect(address, {})).rejects.toMatchObject({
      code: "WATCH_RPC_CHAIN_MISMATCH",
    });
    read.mockImplementation(async (_chain, method) => {
      if (method === "eth_chainId") return "0x38";
      if (method === "eth_blockNumber") return "0xa4";
      if (method === "eth_getLogs") return [log];
      return { timestamp: "0x6553f100", hash: "different" };
    });
    await expect(adapter.collect(address, {})).rejects.toMatchObject({
      code: "WATCH_RPC_DATA_UNAVAILABLE",
    });
  });
});
