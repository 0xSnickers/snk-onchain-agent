import { ChainlinkPriceProvider } from "../src/modules/wallet/chainlink-price.provider";
import { MarketRpcProvider } from "../src/modules/market/market-rpc.provider";
import { HoldingsService } from "../src/modules/wallet/holdings.service";
import { ConnectedHoldingsProvider } from "../src/modules/wallet/connected-holdings.provider";
import { ConnectedWalletService } from "../src/modules/wallet/connected-wallet.service";
import type { ConnectedChain } from "../src/modules/wallet/connected-wallet.service";
import { feedAbi, proxies } from "./chainlink-price.fixture";

const chains = ["bsc", "solana"] as const;
const priceUsd = { bsc: "612.34567891", solana: "149.12345678" };
const valueUsd = {
  bsc: "612.34567891000000061234567891",
  solana: "298.24691370912345678",
};
function fixture(chain: ConnectedChain = "bsc") {
  const now = Math.floor(Date.now() / 1000);
  const feed = (answer: bigint) => ({
    decimals: 8,
    round: [10n, answer, BigInt(now - 10), BigInt(now - 10), 10n],
  });
  const values = { bsc: feed(61234567891n), solana: feed(14912345678n) };
  const read = jest.fn(
    async (
      _chain: string,
      _method: string,
      params: [{ to: string; data: string }, string],
    ) => {
      expect(Object.values(proxies)).toContain(params[0].to);
      const selected =
        params[0].to === proxies.bsc ? values.bsc : values.solana;
      const method = feedAbi.parseTransaction({ data: params[0].data })!.name;
      return feedAbi.encodeFunctionResult(
        method,
        method === "decimals" ? [selected.decimals] : selected.round,
      );
    },
  );
  const bscBlock = jest.fn().mockResolvedValue("0x123");
  const prices = new ChainlinkPriceProvider({
    read,
    bscBlock,
  } as unknown as MarketRpcProvider);
  const balance = chain === "bsc" ? "1.000000000000000001" : "2.000000001";
  const native = jest.fn().mockResolvedValue({
    kind: "NATIVE",
    symbol: chain === "bsc" ? "BNB" : "SOL",
    balance,
    decimals: chain === "bsc" ? 18 : 9,
    valueUsd: null,
  });
  const wallet = {
    current: jest
      .fn()
      .mockResolvedValue({ address: "fixture", scope: "fixture" }),
    connectionVersion: 1,
  };
  const service = new HoldingsService(
    wallet as unknown as ConnectedWalletService,
    { native, bscBlock } as unknown as ConnectedHoldingsProvider,
    prices,
  );
  return { values, read, bscBlock, prices, service, now, balance, native };
}

function expectQuotes(
  result: Awaited<ReturnType<HoldingsService["current"]>>,
  failed: ConnectedChain,
) {
  expect(result.bnbPriceUsd).toBe(failed === "bsc" ? null : priceUsd.bsc);
  expect(result.solPriceUsd).toBe(failed === "solana" ? null : priceUsd.solana);
}

describe("Chainlink independent native quotes through holdings", () => {
  beforeEach(() => jest.spyOn(Date, "now").mockReturnValue(Date.now()));
  afterEach(() => jest.restoreAllMocks());
  it.each(chains)(
    "returns both official quotes and exact current %s native valuation with cache reuse",
    async (chain) => {
      const f = fixture(chain);
      const nativePrice = jest.spyOn(f.prices, "native");
      const quote = jest.spyOn(f.prices, "quote");
      const result = await f.service.current(false, chain);
      expect(result).toMatchObject({
        coverage: "NATIVE_ONLY",
        addressSource: "WALLET_STATUS_ADDRESSES",
        bnbPriceUsd: priceUsd.bsc,
        solPriceUsd: priceUsd.solana,
        assets: [{ balance: f.balance, valueUsd: valueUsd[chain] }],
      });
      expect(result.assets).toHaveLength(1);
      expect(f.native.mock.calls).toEqual([
        chain === "bsc" ? [chain, "fixture", "0x123"] : [chain, "fixture"],
      ]);
      expect(nativePrice).not.toHaveBeenCalled();
      expect(quote.mock.calls).toEqual([
        ["bsc", expect.any(Function)],
        ["solana", expect.any(Function)],
      ]);
      expect(f.bscBlock).toHaveBeenCalledTimes(1);
      expect(f.read).toHaveBeenCalledTimes(4);
      for (const [rpcChain, method, params] of f.read.mock.calls) {
        expect([rpcChain, method]).toEqual(["bsc", "eth_call"]);
        expect(Object.values(proxies)).toContain(params[0].to);
        expect(params[1]).toBe("0x123");
      }
      expect(await f.service.current(false, chain)).toEqual(result);
      expect(f.read).toHaveBeenCalledTimes(4);
    },
  );
  it("scales each feed by runtime decimals independently", async () => {
    const f = fixture("solana");
    f.values.solana.decimals = 6;
    f.values.solana.round[1] = 149123456n;
    expect(await f.service.current(false, "solana")).toMatchObject({
      bnbPriceUsd: priceUsd.bsc,
      solPriceUsd: "149.123456",
      assets: [{ valueUsd: "298.246912149123456" }],
    });
  });
  it.each(chains)(
    "returns both prices for a true zero %s balance",
    async (chain) => {
      const f = fixture(chain);
      const asset = await f.native();
      f.native.mockResolvedValue({ ...asset, balance: "0.0" });
      expect(await f.service.current(false, chain)).toMatchObject({
        bnbPriceUsd: priceUsd.bsc,
        solPriceUsd: priceUsd.solana,
        assets: [{ balance: "0.0", valueUsd: "0.0" }],
      });
      expect(await f.prices.native(chain, "0.0")).toEqual({
        priceUsd: priceUsd[chain],
        valueUsd: "0.0",
      });
      jest.spyOn(Date, "now").mockReturnValue((f.now + 301) * 1000);
      for (const feed of Object.values(f.values))
        feed.round[3] = BigInt(f.now + 301);
      f.values[chain].round[1] = 0n;
      expect(await f.prices.native(chain, "0.0")).toBeNull();
      expectQuotes(await f.service.current(true, chain), chain);
      expect(
        (await f.service.current(false, chain)).assets[0].valueUsd,
      ).toBeNull();
    },
  );
  describe.each(chains)("%s feed validation remains isolated", (failed) => {
    it.each([
      ["zero answer", 1, 0n],
      ["negative answer", 1, -1n],
      ["zero round", 0, 0n],
      ["zero answered round", 4, 0n],
      ["older answered round", 4, 9n],
      ["missing timestamp", 3, 0n],
      ["future timestamp", 3, BigInt(Math.floor(Date.now() / 1000) + 120)],
    ] as const)("keeps the other quote for %s", async (_name, index, value) => {
      const f = fixture(failed);
      f.values[failed].round[index] = value;
      const result = await f.service.current(false, failed);
      expectQuotes(result, failed);
      expect(result.assets[0]).toMatchObject({
        balance: f.balance,
        valueUsd: null,
      });
    });
    it("enforces the existing freshness and clock skew boundaries", async () => {
      const f = fixture(failed);
      const max = failed === "bsc" ? 120 : 1800;
      f.values[failed].round[3] = BigInt(f.now - max);
      expect(await f.prices.quote(failed)).not.toBeNull();
      jest.spyOn(Date, "now").mockReturnValue((f.now + 301) * 1000);
      f.values[failed === "bsc" ? "solana" : "bsc"].round[3] = BigInt(
        f.now + 301,
      );
      f.values[failed].round[3] = BigInt(f.now + 301 - max - 1);
      expectQuotes(await f.service.current(false, failed), failed);
      f.values[failed].round[3] = BigInt(f.now + 301 + 60);
      expect(await f.prices.quote(failed)).not.toBeNull();
      jest.spyOn(Date, "now").mockReturnValue((f.now + 602) * 1000);
      f.values[failed].round[3] = BigInt(f.now + 602 + 61);
      expect(await f.prices.quote(failed)).toBeNull();
    });
    it.each([0, 19, 255, 1.5, NaN])(
      "rejects invalid decimals %s",
      async (decimals) => {
        const f = fixture(failed);
        f.values[failed].decimals = decimals;
        expectQuotes(await f.service.current(false, failed), failed);
      },
    );
    it.each(["decimals", "latestRoundData", "malformed ABI"])(
      "contains %s failures for either selected chain",
      async (failure) => {
        for (const chain of chains) {
          const f = fixture(chain);
          const read = f.read.getMockImplementation()!;
          f.read.mockImplementation(async (rpcChain, rpcMethod, params) => {
            const method = feedAbi.parseTransaction({
              data: params[0].data,
            })!.name;
            if (params[0].to === proxies[failed]) {
              if (failure === "malformed ABI") return "0x";
              if (method === failure) throw new Error("unavailable");
            }
            return read(rpcChain, rpcMethod, params);
          });
          const result = await f.service.current(false, chain);
          expectQuotes(result, failed);
          expect(result.assets[0]).toMatchObject({
            balance: f.balance,
            valueUsd: chain === failed ? null : valueUsd[chain],
          });
        }
      },
    );
  });
  it.each(chains)(
    "keeps %s balance if both feeds fail BSC validation",
    async (chain) => {
      const f = fixture(chain);
      f.bscBlock.mockRejectedValue(new Error("unavailable"));
      if (chain === "bsc") {
        await expect(f.service.current(false, chain)).rejects.toThrow(
          "unavailable",
        );
        expect(f.native).not.toHaveBeenCalled();
      } else {
        expect(await f.service.current(false, chain)).toMatchObject({
          bnbPriceUsd: null,
          solPriceUsd: null,
          assets: [{ balance: f.balance, valueUsd: null }],
        });
      }
    },
  );
  it("refreshes BNB at 45s and SOL at 5min without re-reading a cached balance; fresh still uses price caches", async () => {
    const f = fixture();
    await f.service.current();
    expect(f.read).toHaveBeenCalledTimes(4);
    jest.spyOn(Date, "now").mockReturnValue((f.now + 44) * 1000);
    const first = await f.service.current(true);
    expect(f.native).toHaveBeenCalledTimes(2);
    expect(f.read).toHaveBeenCalledTimes(4);
    jest.spyOn(Date, "now").mockReturnValue((f.now + 46) * 1000);
    f.values.bsc.round[1] = 70000000000n;
    const repriced = await f.service.current();
    expect(repriced).toMatchObject({
      fetchedAt: first.fetchedAt,
      bnbPriceUsd: "700.0",
      solPriceUsd: priceUsd.solana,
      assets: [{ balance: f.balance, valueUsd: "700.0000000000000007" }],
    });
    expect(f.native).toHaveBeenCalledTimes(2);
    expect(f.read).toHaveBeenCalledTimes(5);
    jest.spyOn(Date, "now").mockReturnValue((f.now + 301) * 1000);
    for (const feed of Object.values(f.values))
      feed.round[3] = BigInt(f.now + 301);
    await f.service.current();
    expect(f.read).toHaveBeenCalledTimes(7);
    expect(f.native).toHaveBeenCalledTimes(3);
    expect(
      f.read.mock.calls.filter(
        ([, , params]) =>
          feedAbi.parseTransaction({ data: params[0].data })!.name ===
          "decimals",
      ),
    ).toHaveLength(2);
  });
  it("rechecks feed freshness even while its quote TTL has not expired", async () => {
    const f = fixture();
    f.values.bsc.round[3] = BigInt(f.now - 119);
    expect(await f.prices.quote("bsc")).not.toBeNull();
    jest.spyOn(Date, "now").mockReturnValue((f.now + 2) * 1000);
    expect(await f.prices.quote("bsc")).toBeNull();
  });
  it("isolates failed quote refreshes from cached balances, never substituting zero or an expired price", async () => {
    const f = fixture();
    const first = await f.service.current();
    jest.spyOn(Date, "now").mockReturnValue((f.now + 46) * 1000);
    f.read.mockRejectedValue(new Error("unavailable"));
    expect(await f.service.current()).toMatchObject({
      fetchedAt: first.fetchedAt,
      bnbPriceUsd: null,
      solPriceUsd: priceUsd.solana,
      assets: [{ balance: f.balance, valueUsd: null }],
    });
    expect(f.native).toHaveBeenCalledTimes(1);
  });
  it("retains decimals across a day and retries a failed decimals read instead of caching its rejection", async () => {
    const f = fixture();
    f.read.mockRejectedValueOnce(new Error("unavailable"));
    expect(await f.prices.quote("bsc", "0x123")).toBeNull();
    expect(await f.prices.quote("bsc", "0x123")).not.toBeNull();
    const before = f.read.mock.calls.length;
    jest.spyOn(Date, "now").mockReturnValue((f.now + 86401) * 1000);
    f.values.bsc.round[3] = BigInt(f.now + 86401);
    expect(await f.prices.quote("bsc", "0x124")).not.toBeNull();
    expect(f.read).toHaveBeenCalledTimes(before + 1);
    expect(f.bscBlock).not.toHaveBeenCalled();
  });
});
