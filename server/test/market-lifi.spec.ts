import { ZeroAddress } from "ethers";
import { AppError } from "../src/common/http";
import { PANCAKE_ROUTER } from "../src/modules/market/pancake-quote.provider";
import { SWAP_ABI } from "../src/modules/market/market-unsigned-route.provider";
import { fixture, RECIPIENT, MINT } from "./market-token-quote.fixture";
import {
  base,
  lifiQuote,
  lifiCalls,
  LIFI_ROUTER,
  LIFI_DATA,
} from "./market-lifi.fixture";

describe("BSC Li.Fi / Pancake selection (all upstreams mocked)", () => {
  const savedRpc = process.env.BSC_RPC_URL;
  const savedSol = process.env.SOLANA_RPC_URL;
  beforeEach(() => {
    process.env.BSC_RPC_URL = "https://fixture.example/rpc";
  });
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.LIFI_API_KEY;
  });
  afterAll(() => {
    if (savedRpc === undefined) delete process.env.BSC_RPC_URL;
    else process.env.BSC_RPC_URL = savedRpc;
  });
  it("prefers a complete fly quote with exactly one Li.Fi request and its own calldata", async () => {
    const f = fixture();
    f.setLifi(lifiQuote());
    const q = await f.quote.quote(base);
    expect(q).toMatchObject({
      dex: "LIFI",
      venue: "fly",
      source: "LIFI_V1_QUOTE",
      outAmountRaw: "223456789",
      outAmount: "223.456789",
      minOutAmount: "100",
      routerOrPool: LIFI_ROUTER,
      pairAddress: "",
      blockNumber: "",
      feeAmount: null,
      unsignedRoute: {
        available: true,
        kind: "EVM_CALL",
        to: LIFI_ROUTER,
        data: LIFI_DATA,
        valueWei: "1000000000000000",
        recipient: RECIPIENT,
        minOutAmountRaw: "100000000",
      },
    });
    expect(q.warning).toMatch(/unsigned.*not broadcast/i);
    expect(q.warning).toMatch(/taxes and gas are unverified/i);
    expect(lifiCalls(f)).toHaveLength(1);
    const params = new URL(lifiCalls(f)[0][0]).searchParams;
    expect(Object.fromEntries(params)).toMatchObject({
      fromChain: "56",
      toChain: "56",
      fromAddress: RECIPIENT,
      fromAmount: "1000000000000000",
      allowExchanges: "fly",
      slippage: "0.005",
    });
    expect(params.has("exchange")).toBe(false);
    expect(Date.parse(q.expiresAt) - Date.parse(q.fetchedAt)).toBe(15000);
    expect(q.unsignedRoute?.deadline).toBe(
      Math.floor(Date.parse(q.expiresAt) / 1000),
    );
  });
  it("retries only a fly 404 once without exchange restriction, preserving official venue", async () => {
    const f = fixture();
    f.setLifi({ ...lifiQuote(), tool: "sushiswap" }, true);
    expect(await f.quote.quote(base)).toMatchObject({
      dex: "LIFI",
      venue: "sushiswap",
    });
    const calls = lifiCalls(f);
    expect(calls).toHaveLength(2);
    expect(new URL(calls[0][0]).searchParams.get("allowExchanges")).toBe("fly");
    expect(new URL(calls[1][0]).searchParams.has("allowExchanges")).toBe(false);
    expect(calls[0][3]).toBe(calls[1][3]); // shared timeout budget
  });
  it.each([
    new AppError("UPSTREAM_RATE_LIMITED", "Upstream HTTP 429"),
    new AppError("UPSTREAM_HTTP_ERROR", "Upstream HTTP 500"),
    new Error("private network details"),
  ])(
    "falls back without retry for rate limit/network/non-404 errors",
    async (error) => {
      const f = fixture();
      f.failLifi(error);
      expect(await f.quote.quote(base)).toMatchObject({
        dex: "PANCAKESWAP_V2",
        routerOrPool: PANCAKE_ROUTER,
        unsignedRoute: { to: PANCAKE_ROUTER },
      });
      expect(lifiCalls(f)).toHaveLength(1);
    },
  );
  it.each([
    ["223456789", "LIFI", LIFI_ROUTER],
    ["123456788", "PANCAKESWAP_V2", PANCAKE_ROUTER],
    ["123456789", "LIFI", LIFI_ROUTER],
  ])(
    "compares raw %s and keeps the %s amount and calldata together (ties select Li.Fi)",
    async (out, dex, router) => {
      const f = fixture();
      f.setLifi(lifiQuote(out));
      const q = await f.quote.quote(base);
      expect(q.dex).toBe(dex);
      expect(q.unsignedRoute?.to).toBe(router);
      expect(q.outAmountRaw).toBe(dex === "LIFI" ? out : "123456789");
      if (dex === "LIFI") expect(q.unsignedRoute?.data).toBe(LIFI_DATA);
      else {
        const args = SWAP_ABI.decodeFunctionData(
          "swapExactETHForTokens",
          q.unsignedRoute!.data!,
        );
        expect(args[0].toString()).toBe(q.unsignedRoute?.minOutAmountRaw);
        expect(q.unsignedRoute?.data).not.toBe(LIFI_DATA);
      }
    },
  );
  it("returns Li.Fi when no direct Pancake pair exists", async () => {
    const f = fixture();
    f.setLifi(lifiQuote());
    f.setPool(ZeroAddress);
    expect(await f.quote.quote(base)).toMatchObject({
      dex: "LIFI",
      unsignedRoute: { to: LIFI_ROUTER },
    });
  });
  it.each([
    undefined,
    {},
    { to: LIFI_ROUTER },
    { to: "invalid", data: LIFI_DATA },
    { to: LIFI_ROUTER, data: "0xnope", value: "0" },
  ])(
    "never combines an incomplete Li.Fi quote with a Pancake route",
    async (transactionRequest) => {
      const f = fixture();
      f.setLifi({ ...lifiQuote(), transactionRequest });
      expect(await f.quote.quote(base)).toMatchObject({
        dex: "PANCAKESWAP_V2",
        outAmountRaw: "123456789",
        unsignedRoute: { to: PANCAKE_ROUTER },
      });
      f.setPool(ZeroAddress);
      await expect(f.quote.quote(base)).rejects.toMatchObject({
        code: "QUOTE_UNAVAILABLE",
        status: 409,
        message: expect.stringMatching(
          /Li.Fi missing or invalid transactionRequest.*PancakeSwap V2/,
        ),
      });
    },
  );
  it("reports both failures with no DexScreener market-price fallback", async () => {
    const f = fixture();
    f.setPool(ZeroAddress);
    await expect(f.quote.quote(base)).rejects.toMatchObject({
      code: "QUOTE_UNAVAILABLE",
      status: 409,
      message: expect.stringMatching(
        /Li.Fi no route.*No direct PancakeSwap V2 pair/,
      ),
    });
    expect(lifiCalls(f)).toHaveLength(2);
    expect(f.json.mock.calls.some(([url]) => url.includes("dexscreener"))).toBe(
      false,
    );
  });
  it("starts Pancake while Li.Fi is pending", async () => {
    const f = fixture();
    let release!: (q: ReturnType<typeof lifiQuote>) => void;
    const upstream = f.json.getMockImplementation()!;
    f.json.mockImplementation((url, ...args) =>
      url.startsWith("https://li.quest/")
        ? new Promise((resolve) => {
            release = resolve;
          })
        : upstream(url, ...args),
    );
    const pending = f.quote.quote(base);
    // Let the mocked async RPC chain settle without real timers or network.
    for (let i = 0; i < 80; i++) await Promise.resolve();
    expect(
      f.json.mock.calls.some(
        ([, body]) =>
          body?.method === "eth_call" &&
          JSON.stringify(body).includes("0xd06ca61f"),
      ),
    ).toBe(true);
    release(lifiQuote());
    await pending;
  });
  it("does not send an optional API key when absent", async () => {
    delete process.env.LIFI_API_KEY;
    const f = fixture();
    f.setLifi(lifiQuote());
    await f.quote.quote(base);
    expect(Object.hasOwn(lifiCalls(f)[0][2]!, "x-lifi-api-key")).toBe(false);
  });
  it("keeps a configured key only in the header and sanitizes errors/logs", async () => {
    const key = "test-only-lifi-secret";
    process.env.LIFI_API_KEY = key;
    const logs = [
      jest.spyOn(console, "log").mockImplementation(),
      jest.spyOn(console, "warn").mockImplementation(),
      jest.spyOn(console, "error").mockImplementation(),
    ];
    const f = fixture();
    f.setLifi(lifiQuote());
    const q = await f.quote.quote(base);
    const calls = lifiCalls(f);
    expect(calls[0][2]?.["x-lifi-api-key"] === key).toBe(true);
    expect(JSON.stringify([q, calls[0][0], calls[0][1]]).includes(key)).toBe(
      false,
    );
    f.failLifi(new Error(`unsafe upstream ${key}`));
    f.setPool(ZeroAddress);
    const error = await f.quote.quote(base).catch((e: Error) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(JSON.stringify(error).includes(key)).toBe(false);
    expect(String(error).includes(key)).toBe(false);
    expect(
      JSON.stringify(logs.map((spy) => spy.mock.calls)).includes(key),
    ).toBe(false);
  });
  it("never calls Li.Fi on Solana", async () => {
    process.env.SOLANA_RPC_URL = "https://fixture.example/rpc";
    const f = fixture();
    try {
      expect(
        await f.quote.quote({
          ...base,
          chain: "solana",
          payAsset: "SOL",
          tokenAddress: MINT,
        }),
      ).toMatchObject({ source: "JUPITER_SWAP_V2_ORDER" });
      expect(lifiCalls(f)).toHaveLength(0);
    } finally {
      if (savedSol === undefined) delete process.env.SOLANA_RPC_URL;
      else process.env.SOLANA_RPC_URL = savedSol;
    }
  });
});
