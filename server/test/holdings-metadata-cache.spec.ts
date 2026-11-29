import { NetworkService } from "../src/common/network.service";
import { HoldingsMetadataCache } from "../src/modules/wallet/holdings-metadata-cache";
import { HoldingsMetadataProvider } from "../src/modules/wallet/holdings-metadata.provider";
import { dataJson, fixture, owner, token } from "./holdings-metadata.fixture";

describe("bounded NFT metadata cache and work", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });
  it("batches 76 NFTs at <=20 calls, bounds RPC/HTTP concurrency and merges requests", async () => {
    let rpcActive = 0,
      rpcMax = 0,
      httpActive = 0,
      httpMax = 0;
    const { service, json } = fixture({
      collection: "https://example.com/metadata",
      http: async () => {
        httpMax = Math.max(httpMax, ++httpActive);
        await new Promise((resolve) => setTimeout(resolve, 1));
        httpActive--;
        return { image: "https://example.com/image.png" };
      },
    });
    const implementation = json.getMockImplementation()!;
    json.mockImplementation(async (...args) => {
      if (!Array.isArray(args[1])) return implementation(...args);
      rpcMax = Math.max(rpcMax, ++rpcActive);
      await new Promise((resolve) => setTimeout(resolve, 1));
      try {
        return await implementation(...args);
      } finally {
        rpcActive--;
      }
    });
    const contracts = Array.from({ length: 76 }, (_, i) => ({
      address: token(i),
    }));
    const results = await Promise.all([
      service.resolve("bsc", owner, contracts),
      service.resolve("bsc", owner, contracts),
    ]);
    expect(
      results.every(
        (result) => result.images.size === 76 && result.failures.length === 0,
      ),
    ).toBe(true);
    expect(rpcMax).toBe(2);
    expect(httpMax).toBe(4);
    const batches = json.mock.calls.filter((call) => Array.isArray(call[1]));
    expect(batches).toHaveLength(4);
    expect(batches.every((call) => (call[1] as unknown[]).length <= 20)).toBe(
      true,
    );
    expect(json.mock.calls.filter((call) => !call[1])).toHaveLength(76);
    await service.resolve("bsc", owner, contracts);
    expect(json).toHaveBeenCalledTimes(80);
  });
  it("keeps image/missing/failure TTLs independent of the 20s holdings cache", async () => {
    let now = 0;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    const { service, json } = fixture({
      collection: dataJson({ image: "https://example.com/image.png" }),
    });
    const run = () => service.resolve("bsc", owner, [{ address: token() }]);
    await run();
    now = 20001;
    await run();
    expect(json).toHaveBeenCalledTimes(1);
    now = 24 * 60 * 60 * 1000 + 1;
    await run();
    expect(json).toHaveBeenCalledTimes(2);
    const missing = fixture({ noOwned: true });
    const miss = () =>
      missing.service.resolve("bsc", owner, [{ address: token() }]);
    await miss();
    const missCount = missing.json.mock.calls.length;
    now += 20001;
    await miss();
    expect(missing.json).toHaveBeenCalledTimes(missCount);
    now += 60 * 60 * 1000;
    await miss();
    expect(missing.json.mock.calls.length).toBeGreaterThan(missCount);
    const failed = fixture({
      collection: "https://example.com/metadata",
      noOwned: true,
      http: async () => {
        throw new Error("unavailable");
      },
    });
    const fail = () =>
      failed.service.resolve("bsc", owner, [{ address: token() }]);
    expect((await fail()).failures).toHaveLength(1);
    const failCount = failed.json.mock.calls.length;
    now += 20001;
    await fail();
    expect(failed.json).toHaveBeenCalledTimes(failCount);
    now += 40000;
    await fail();
    expect(failed.json.mock.calls.length).toBeGreaterThan(failCount);
  });
  it("partitions owner discovery while sharing collection/token metadata", async () => {
    const { service, calls } = fixture();
    await service.resolve("bsc", owner, [{ address: token() }]);
    const before = calls.filter((call) => call.method === "tokenURI").length;
    const next = await service.resolve("bsc", token(99), [
      { address: token() },
    ]);
    expect(next.images.get(token())).toBeNull();
    expect(calls.filter((call) => call.method === "tokenURI")).toHaveLength(
      before,
    );
    expect(calls.filter((call) => call.method === "contractURI")).toHaveLength(
      1,
    );
  });
  it("expires owned IDs after 60s and rechecks ownership before reusing token images", async () => {
    let now = 0,
      held = true;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    const { service } = fixture({
      call: (method) =>
        method === "ownerOf" ? (held ? owner : token(99)) : undefined,
    });
    const run = () => service.resolve("bsc", owner, [{ address: token() }]);
    expect((await run()).images.get(token())).toBe(
      "https://example.com/nft.png",
    );
    now = 60001;
    held = false;
    expect((await run()).images.get(token())).toBeNull();
  });
  it("returns explicit null failures within the total budget even if upstream stalls", async () => {
    jest.useFakeTimers();
    jest.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    });
    const json = jest.fn(() => new Promise<never>(() => {}));
    const service = new HoldingsMetadataProvider({
      json,
    } as unknown as NetworkService);
    const request = service.resolve("bsc", owner, [{ address: token() }]);
    await jest.advanceTimersByTimeAsync(12000);
    const result = await request;
    expect(result.images.get(token())).toBeNull();
    expect(result.failures[0].code).toBe("HOLDINGS_METADATA_TIMEOUT");
  });
  it("caps cache entries and evicts the oldest without fabricating a value", async () => {
    const cache = new HoldingsMetadataCache();
    const load = jest.fn(async () => "https://example.com/image.png");
    for (let i = 0; i < 2001; i++)
      await cache.get(String(i), load, () => 100000);
    await cache.get("2000", load, () => 100000);
    expect(load).toHaveBeenCalledTimes(2001);
    await cache.get("0", load, () => 100000);
    expect(load).toHaveBeenCalledTimes(2002);
  });
});
