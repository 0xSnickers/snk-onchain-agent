import { WatchSolanaAdapter } from "../src/modules/watch/watch-solana.adapter";
import {
  parseSolana,
  type SolanaTransaction,
} from "../src/modules/watch/watch-solana-parser";
import { WatchRpcProvider } from "../src/modules/watch/watch-rpc.provider";
const owner = "owner",
  mint = "mint";
const signature = (n: number) => "1".repeat(63) + "23456789ABC"[n];
function transaction(amount = "9007199254740993000"): SolanaTransaction {
  return {
    blockTime: 1700000000,
    meta: {
      err: null,
      preTokenBalances: [
        {
          accountIndex: 1,
          mint,
          owner,
          uiTokenAmount: { amount: "0", decimals: 9 },
        },
      ],
      postTokenBalances: [
        {
          accountIndex: 1,
          mint,
          owner,
          uiTokenAmount: { amount, decimals: 9 },
        },
      ],
    },
    transaction: { message: { instructions: [] } },
  };
}
describe("Solana wallet evidence and incremental checkpoint", () => {
  it("preserves exact owner-scoped quantities without guessing trades, balances or USD", () => {
    const tx = transaction();
    tx.meta!.postTokenBalances!.push({
      accountIndex: 2,
      mint: "other",
      owner: "unwatched",
      uiTokenAmount: { amount: "100", decimals: 0 },
    });
    expect(parseSolana(tx, owner, signature(0))).toEqual([
      expect.objectContaining({
        direction: "TRANSFER",
        amountRaw: "9007199254740993000",
        amountUi: "9007199254.740993000",
        source: "SOLANA_RPC_TOKEN_BALANCE_DELTA",
        valueUsd: null,
      }),
    ]);
    tx.meta!.err = { failed: true };
    expect(parseSolana(tx, owner, signature(0))).toEqual([]);
  });
  it("aggregates multiple owned accounts of a mint and handles closed accounts' missing owner", () => {
    const tx = transaction("0");
    tx.meta!.preTokenBalances![0].uiTokenAmount.amount = "1000";
    delete tx.meta!.postTokenBalances![0].owner;
    expect(parseSolana(tx, owner, signature(0))[0].amountRaw).toBe("-1000");
    tx.meta!.postTokenBalances!.push({
      accountIndex: 2,
      mint,
      owner,
      uiTokenAmount: { amount: "1000", decimals: 9 },
    });
    expect(parseSolana(tx, owner, signature(0))).toEqual([]);
  });
  it("only emits explicitly decoded native transfers, never fee or rent deltas", () => {
    const tx = transaction("0");
    tx.transaction.message.instructions.push({
      programId: "11111111111111111111111111111111",
      parsed: {
        type: "transfer",
        info: { source: owner, destination: "counterparty", lamports: 100 },
      },
    });
    expect(parseSolana(tx, owner, signature(0))).toEqual([
      expect.objectContaining({
        tokenSymbol: "SOL",
        amountRaw: "-100",
        counterparty: "counterparty",
        logIndex: "native:0",
      }),
    ]);
    tx.blockTime = null;
    expect(() => parseSolana(tx, owner, signature(0))).toThrow(
      "transaction data unavailable",
    );
  });
  function fixture(
    pages: { signature: string; err: unknown }[][],
    tx: SolanaTransaction | null = transaction(),
  ) {
    const read = jest.fn(async (_chain, method) => {
      if (method === "getGenesisHash")
        return "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
      if (method === "getSignaturesForAddress") return pages.shift();
      return tx;
    });
    return {
      read,
      adapter: new WatchSolanaAdapter({ read } as unknown as WatchRpcProvider),
    };
  }
  it("requests transactions through version 1 and skips failed on-chain signatures", async () => {
    const { adapter, read } = fixture([
      [
        { signature: signature(0), err: { InstructionError: [0, "failed"] } },
        { signature: signature(1), err: null },
      ],
    ]);
    const result = await adapter.collect(owner, {});
    expect(
      read.mock.calls.filter(([, method]) => method === "getTransaction"),
    ).toHaveLength(1);
    expect(read).toHaveBeenCalledWith("solana", "getTransaction", [
      signature(1),
      {
        encoding: "jsonParsed",
        commitment: "finalized",
        maxSupportedTransactionVersion: 1,
      },
    ]);
    expect(result.events).toEqual([
      expect.objectContaining({ txHash: signature(1), direction: "TRANSFER" }),
    ]);
    expect(result.cursor).toEqual({ head: signature(0) });
  });
  it("bootstraps bounded history and drains busy intervals before moving the durable head", async () => {
    const page = Array.from({ length: 10 }, (_, n) => ({
      signature: signature(n),
      err: null,
    }));
    const { read, adapter } = fixture([page, page, []]);
    const initial = await adapter.collect(owner, {});
    expect(initial.cursor).toEqual({ head: signature(0) });
    const catchUp = await adapter.collect(owner, { head: "old-head" });
    expect(catchUp.cursor).toEqual({
      head: "old-head",
      target: signature(0),
      before: signature(9),
    });
    expect(catchUp.catchUp).toBe(true);
    const done = await adapter.collect(owner, catchUp.cursor as never);
    expect(done.cursor).toEqual({ head: signature(0) });
    expect(read).toHaveBeenLastCalledWith("solana", "getSignaturesForAddress", [
      owner,
      {
        limit: 10,
        commitment: "finalized",
        until: "old-head",
        before: signature(9),
      },
    ]);
  });
  it("returns honest empty only after successful collection; missing tx never advances a checkpoint", async () => {
    expect((await fixture([[]]).adapter.collect(owner, {})).events).toEqual([]);
    const empty = fixture(
      [[{ signature: signature(0), err: null }]],
      transaction("0"),
    );
    expect(await empty.adapter.collect(owner, {})).toEqual({
      events: [],
      cursor: { head: signature(0) },
      catchUp: false,
    });
    await expect(
      fixture([[{ signature: signature(0), err: null }]], null).adapter.collect(
        owner,
        {},
      ),
    ).rejects.toMatchObject({ code: "WATCH_RPC_DATA_UNAVAILABLE" });
    const { adapter, read } = fixture([[]]);
    read.mockImplementationOnce(async () => "devnet" as never);
    await expect(adapter.collect(owner, {})).rejects.toMatchObject({
      code: "WATCH_RPC_CHAIN_MISMATCH",
    });
  });
});
