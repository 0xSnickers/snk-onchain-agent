import { WatchRpcProvider } from "../src/modules/watch/watch-rpc.provider";
import { NetworkService } from "../src/common/network.service";
import { AppError } from "../src/common/http";
describe("watch RPC server-only validation and redaction", () => {
  const original = {
    bsc: process.env.BSC_RPC_URL,
    solana: process.env.SOLANA_RPC_URL,
    bscFallbacks: process.env.BSC_RPC_FALLBACK_URLS,
    solanaFallbacks: process.env.SOLANA_RPC_FALLBACK_URLS,
  };
  const json = jest.fn();
  const rpc = new WatchRpcProvider({ json } as unknown as NetworkService);
  afterEach(() => {
    for (const [key, value] of [
      ["BSC_RPC_URL", original.bsc],
      ["SOLANA_RPC_URL", original.solana],
      ["BSC_RPC_FALLBACK_URLS", original.bscFallbacks],
      ["SOLANA_RPC_FALLBACK_URLS", original.solanaFallbacks],
    ])
      if (value === undefined) delete process.env[key!];
      else process.env[key!] = value;
    json.mockReset();
  });
  it("distinguishes unset / unsafe config without making requests", async () => {
    delete process.env.SOLANA_RPC_URL;
    await expect(rpc.read("solana", "getHealth", [])).rejects.toMatchObject({
      code: "WATCH_RPC_UNSET",
    });
    for (const url of [
      "http://public.example/secret",
      "file:///secret",
      "https://u:secret@rpc.example",
      "not a url",
    ]) {
      process.env.SOLANA_RPC_URL = url;
      expect(rpc.configuration("solana")).toBe("WATCH_RPC_INVALID");
    }
    expect(json).not.toHaveBeenCalled();
    for (const url of [
      "https://rpc.example/secret?api-key=secret",
      "http://127.0.0.1:8545",
      "http://[::1]:8545",
    ]) {
      process.env.SOLANA_RPC_URL = url;
      expect(rpc.configuration("solana")).toBeNull();
    }
  });
  it("never passes raw provider or network errors into the application error", async () => {
    process.env.BSC_RPC_URL = "https://rpc.example/secret";
    json.mockRejectedValueOnce(new Error("https://rpc.example/secret"));
    await expect(rpc.read("bsc", "eth_chainId", [])).rejects.toMatchObject({
      code: "WATCH_RPC_ERROR",
      message: "Chain RPC failed; collection will retry",
    });
    json.mockResolvedValueOnce({ error: { code: -32005, message: "secret" } });
    await expect(rpc.read("bsc", "eth_chainId", [])).rejects.toMatchObject({
      code: "WATCH_RPC_RATE_LIMITED",
    });
    json.mockRejectedValueOnce(new AppError("UPSTREAM_RATE_LIMITED", "secret"));
    await expect(rpc.read("bsc", "eth_chainId", [])).rejects.toMatchObject({
      code: "WATCH_RPC_RATE_LIMITED",
    });
    json.mockResolvedValueOnce({});
    await expect(rpc.read("bsc", "eth_chainId", [])).rejects.toMatchObject({
      code: "WATCH_RPC_ERROR",
    });
  });
  it("batches JSON-RPC calls, aligns out-of-order ids, and redacts batch errors", async () => {
    process.env.SOLANA_RPC_URL = "https://rpc.example/secret";
    json.mockResolvedValueOnce([
      { id: 1, result: "tx-b" },
      { id: 0, result: "tx-a" },
    ]);
    const results = await rpc.readBatch<string>("solana", [
      { method: "getTransaction", params: ["sig-a"] },
      { method: "getTransaction", params: ["sig-b"] },
    ]);
    expect(results).toEqual(["tx-a", "tx-b"]);
    expect(json).toHaveBeenCalledTimes(1);

    json.mockResolvedValueOnce([
      { id: 0, result: "ok" },
      { id: 1, error: { code: 429, message: "secret" } },
    ]);
    await expect(
      rpc.readBatch("solana", [
        { method: "getTransaction", params: ["sig-a"] },
        { method: "getTransaction", params: ["sig-b"] },
      ]),
    ).rejects.toMatchObject({ code: "WATCH_RPC_RATE_LIMITED" });
  });

  it("fails over to fallback RPC on 429 and splits batches into <= 8 sub-requests", async () => {
    process.env.SOLANA_RPC_URL = "https://primary.rpc.example/key";
    process.env.SOLANA_RPC_FALLBACK_URLS = "https://backup.rpc.example/key";
    json
      .mockResolvedValueOnce({ error: { code: 429, message: "rate limited" } })
      .mockResolvedValueOnce({ result: "ok-from-backup" });
    const value = await rpc.read<string>("solana", "getHealth", []);
    expect(value).toBe("ok-from-backup");
    expect(json.mock.calls[0][0]).toBe("https://primary.rpc.example/key");
    expect(json.mock.calls[1][0]).toBe("https://backup.rpc.example/key");

    // Subsequent call skips cooling primary and routes straight to healthy backup.
    json.mockReset();
    json.mockImplementation(async (_url, body: { id: number }[]) =>
      body.map((c) => ({ id: c.id, result: `r-${c.id}` })),
    );
    const tenCalls = Array.from({ length: 10 }, (_, i) => ({
      method: "getTransaction",
      params: [`sig-${i}`],
    }));
    const batch = await rpc.readBatch<string>("solana", tenCalls);
    expect(batch).toHaveLength(10);
    // 10 calls must be split into 2 chunks (8 + 2), never 10 in one burst.
    expect(json).toHaveBeenCalledTimes(2);
    expect(json.mock.calls[0][0]).toBe("https://backup.rpc.example/key");
    expect(json.mock.calls[0][1]).toHaveLength(8);
    expect(json.mock.calls[1][1]).toHaveLength(2);
  });

  it("skips Chainstack for getSignaturesForAddress, round-robins getTransaction across 3 vendors, and sub-batches Chainstack to <= 2", async () => {
    const freshRpc = new WatchRpcProvider({ json } as unknown as NetworkService);
    const helius = "https://mainnet.helius-rpc.com/?api-key=demo";
    const quicknode = "https://owl.solana-mainnet.quiknode.pro/demo";
    const chainstack = "https://solana-mainnet.core.chainstack.com/demo";
    process.env.SOLANA_RPC_URL = helius;
    process.env.SOLANA_RPC_FALLBACK_URLS = `${quicknode},${chainstack}`;

    // 3 getSignaturesForAddress calls must only rotate Helius <-> QuickNode, never Chainstack.
    json.mockResolvedValue({ result: [] });
    for (let i = 0; i < 3; i++) {
      await freshRpc.read("solana", "getSignaturesForAddress", ["owner", { limit: 1 }]);
    }
    expect(json.mock.calls.map((c) => c[0])).toEqual([helius, quicknode, helius]);

    // 3 getTransaction batches (6 calls each) rotate Helius (1x6) -> QuickNode (1x6) -> Chainstack (3x2)!
    json.mockReset();
    json.mockImplementation(async (_url, body: { id: number }[]) =>
      body.map((c) => ({ id: c.id, result: `tx-${c.id}` })),
    );
    const sixCalls = Array.from({ length: 6 }, (_, i) => ({
      method: "getTransaction",
      params: [`sig-${i}`],
    }));
    await freshRpc.readBatch("solana", sixCalls);
    await freshRpc.readBatch("solana", sixCalls);
    const csOut = await freshRpc.readBatch("solana", sixCalls);
    expect(csOut).toHaveLength(6);
    expect(json.mock.calls.map((c) => [c[0], (c[1] as unknown[]).length])).toEqual([
      [helius, 6],
      [quicknode, 6],
      [chainstack, 2],
      [chainstack, 2],
      [chainstack, 2],
    ]);
  });
});
