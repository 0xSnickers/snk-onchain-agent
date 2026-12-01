import { AppError } from "../src/common/http";
import { BSC_USDT } from "../src/modules/market/pancake-quote.provider";
import { fixture } from "./market-token-quote.fixture";
import { base, lifiQuote, lifiCalls, LIFI_ROUTER } from "./market-lifi.fixture";

describe("Li.Fi response validation and deadline (mock upstreams)", () => {
  const saved = process.env.BSC_RPC_URL;
  beforeEach(() => {
    process.env.BSC_RPC_URL = "https://fixture.example/rpc";
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.BSC_RPC_URL;
    else process.env.BSC_RPC_URL = saved;
  });
  const invalid = [
    { estimate: { toAmount: "0" } },
    { estimate: { toAmount: "1e20" } },
    { estimate: { toAmount: "-1" } },
    { estimate: { toAmount: "01" } },
    {
      estimate: {
        toAmount:
          "999999999999999999999999999999999999999999999999999999999999999999999999999999",
      },
    },
    { estimate: { toAmount: "223456789", toAmountMin: "223456790" } },
    { estimate: { toAmount: "223456789", toAmountMin: "0" } },
    { estimate: { toAmount: "223456789", fromAmount: "999" } },
    { action: { ...lifiQuote().action, fromChainId: 1 } },
    { action: { ...lifiQuote().action, toChainId: 1 } },
    { action: { ...lifiQuote().action, fromAmount: "999" } },
    {
      action: {
        ...lifiQuote().action,
        fromToken: { address: BSC_USDT, chainId: 56, decimals: 18 },
      },
    },
    {
      action: {
        ...lifiQuote().action,
        toToken: { ...lifiQuote().action.toToken, decimals: 18 },
      },
    },
    {
      action: {
        ...lifiQuote().action,
        toToken: { ...lifiQuote().action.toToken, chainId: 1 },
      },
    },
    { action: { ...lifiQuote().action, toAddress: LIFI_ROUTER } },
    { action: { ...lifiQuote().action, fromAddress: LIFI_ROUTER } },
    { action: { ...lifiQuote().action, slippage: 0.5 } },
    { transactionRequest: { ...lifiQuote().transactionRequest, value: "-1" } },
    {
      transactionRequest: { ...lifiQuote().transactionRequest, value: "0xzz" },
    },
    {
      transactionRequest: {
        ...lifiQuote().transactionRequest,
        from: LIFI_ROUTER,
      },
    },
    { transactionRequest: { ...lifiQuote().transactionRequest, chainId: 1 } },
  ];
  it.each(invalid)(
    "rejects malformed/mismatched data instead of using its output: %j",
    async (change) => {
      const f = fixture();
      f.setLifi({ ...lifiQuote(), ...change });
      expect(await f.quote.quote(base)).toMatchObject({
        dex: "PANCAKESWAP_V2",
        outAmountRaw: "123456789",
      });
      expect(lifiCalls(f)).toHaveLength(1); // invalid response is not a no-route retry
    },
  );
  it.each([
    ["0.2", "0.002", "223009875"],
    ["0.5", "0.005", "222339505"],
    ["1.0", "0.01", "221222221"],
  ] as const)(
    "maps %s%% slippage and floors the missing minimum with an explicit warning",
    async (slippage, value, min) => {
      const f = fixture();
      const q = lifiQuote();
      f.setLifi({
        ...q,
        action: { ...q.action, slippage: Number(value) },
        estimate: { toAmount: q.estimate.toAmount },
      });
      const result = await f.quote.quote({ ...base, slippage });
      expect(result).toMatchObject({
        dex: "LIFI",
        unsignedRoute: { minOutAmountRaw: min },
      });
      expect(result.warning).toContain("calculated locally as floor");
      expect(new URL(lifiCalls(f)[0][0]).searchParams.get("slippage")).toBe(
        value,
      );
    },
  );
  it("accepts the official zero-address native alias only for native BNB", async () => {
    const f = fixture();
    const q = lifiQuote();
    f.setLifi({
      ...q,
      action: {
        ...q.action,
        fromToken: { ...q.action.fromToken, address: "0x" + "00".repeat(20) },
      },
    });
    expect(await f.quote.quote(base)).toMatchObject({ dex: "LIFI" });
  });
  it("rejects a locally calculated zero minimum", async () => {
    const f = fixture();
    f.setLifi({ ...lifiQuote(), estimate: { toAmount: "1" } });
    f.setPool("0x" + "00".repeat(20));
    await expect(f.quote.quote(base)).rejects.toThrow(
      /minimum output rounds to zero/,
    );
  });
  it("uses verified USDT decimals, official payment address, and names the approval spender without approving", async () => {
    const f = fixture();
    const q = lifiQuote();
    f.setLifi({
      ...q,
      action: {
        ...q.action,
        fromAmount: "1000",
        fromToken: { address: BSC_USDT, chainId: 56, decimals: 6 },
      },
      estimate: {
        ...q.estimate,
        fromAmount: "1000",
        gasCosts: [{ amount: "999999999999999" }],
      },
      transactionRequest: { ...q.transactionRequest, value: "0x0" },
    });
    const result = await f.quote.quote({ ...base, payAsset: "USDT" });
    expect(result).toMatchObject({
      dex: "LIFI",
      feeAmount: null,
      unsignedRoute: { valueWei: "0" },
    });
    expect(result.warning).toContain(`spender=${LIFI_ROUTER}`);
    expect(result.warning).toContain("does not send approve");
    expect(new URL(lifiCalls(f)[0][0]).searchParams.get("fromToken")).toBe(
      "0x55d398326f99059fF775485246999027B3197955",
    );
    expect(new URL(lifiCalls(f)[0][0]).searchParams.get("fromAmount")).toBe(
      "1000",
    );
  });
  it("rejects expiration while reading either supplier, even if another quote succeeded", async () => {
    const f = fixture();
    let now = 100000;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    const upstream = f.json.getMockImplementation()!;
    f.json.mockImplementation(async (url, ...args) => {
      if (url.startsWith("https://li.quest/")) {
        now += 15000;
        return lifiQuote();
      }
      return upstream(url, ...args);
    });
    await expect(f.quote.quote(base)).rejects.toThrow(/expired during reads/);
  });
  it("combines 429 and Pancake failure as 409 without retry or leaking raw details", async () => {
    const f = fixture();
    f.failLifi(new AppError("UPSTREAM_RATE_LIMITED", "private details"));
    f.failPoolRead(3);
    await expect(f.quote.quote(base)).rejects.toMatchObject({
      code: "QUOTE_UNAVAILABLE",
      status: 409,
      message: expect.stringMatching(
        /Li.Fi rate limited.*PancakeSwap V2 pool read reverted/,
      ),
    });
    expect(lifiCalls(f)).toHaveLength(1);
  });
});
