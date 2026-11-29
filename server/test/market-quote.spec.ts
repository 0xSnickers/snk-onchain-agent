import { ZeroAddress } from "ethers";
import { fixture, TOKEN, MINT, POOL } from "./market-token-quote.fixture";
import { WBNB, BSC_USDT } from "../src/modules/market/pancake-quote.provider";
import type { MarketQuoteRequest } from "../../packages/contracts/src/market";

describe("RPC/Jupiter quote", () => {
  const saved = {
    bsc: process.env.BSC_RPC_URL,
    sol: process.env.SOLANA_RPC_URL,
  };
  beforeEach(() => {
    process.env.BSC_RPC_URL = "http://127.0.0.1:1234";
    process.env.SOLANA_RPC_URL = "http://localhost:1234";
  });
  afterAll(() => {
    if (saved.bsc === undefined) delete process.env.BSC_RPC_URL;
    else process.env.BSC_RPC_URL = saved.bsc;
    if (saved.sol === undefined) delete process.env.SOLANA_RPC_URL;
    else process.env.SOLANA_RPC_URL = saved.sol;
  });
  const base: MarketQuoteRequest = {
    chain: "bsc",
    tokenAddress: TOKEN,
    payAsset: "BNB",
    amount: "0.0100",
    slippage: "0.5",
  };
  it("uses verified router output, exact integers and a pinned block; no marketplace or broadcast", async () => {
    const f = fixture();
    const q = await f.quote.quote(base);
    expect(q).toMatchObject({
      payAmount: "0.0100",
      outAmount: "123.456789",
      outAmountRaw: "123456789",
      minOutAmount: "122.839505",
      feeAmount: null,
      source: "BSC_RPC_PANCAKE_V2_GETAMOUNTSOUT",
      pairAddress: POOL,
      path: [WBNB, TOKEN],
      blockNumber: "0x1234",
    });
    expect(Date.parse(q.expiresAt) - Date.parse(q.fetchedAt)).toBe(15000);
    expect(
      f.json.mock.calls.every(
        (c) => !!c[1] || c[0].startsWith("https://li.quest/v1/quote?"),
      ),
    ).toBe(true);
    const calls = f.json.mock.calls.filter((c) => !!c[1]).map((c) => c[1]!);
    expect(
      calls.every((c) =>
        ["eth_chainId", "eth_blockNumber", "eth_getCode", "eth_call"].includes(
          c.method,
        ),
      ),
    ).toBe(true);
    expect(
      calls
        .filter((c) => ["eth_call", "eth_getCode"].includes(c.method))
        .every((c) => c.params[1] === "0x1234"),
    ).toBe(true);
  });
  it("uses chain decimals for USDT and defaults to 50 bps slippage", async () => {
    const f = fixture();
    const result = await f.quote.quote({
      ...base,
      payAsset: "USDT",
      slippage: undefined,
    });
    expect(result.path).toEqual([BSC_USDT, TOKEN]);
    expect(result.minOutAmount).toBe("122.839505");
  });
  it("does not cache a missing pool or fall back to DexScreener price", async () => {
    const f = fixture();
    f.setPool(ZeroAddress);
    await expect(f.quote.quote(base)).rejects.toMatchObject({
      code: "QUOTE_UNAVAILABLE",
    });
    f.setPool(POOL);
    expect((await f.quote.quote(base)).outAmount).toBe("123.456789");
    expect(
      f.json.mock.calls.every(
        (c) => !!c[1] || c[0].startsWith("https://li.quest/v1/quote?"),
      ),
    ).toBe(true);
  });
  it("does not invent a wrap-only swap", async () => {
    await expect(
      fixture().quote.quote({ ...base, tokenAddress: WBNB }),
    ).rejects.toMatchObject({ code: "QUOTE_UNAVAILABLE" });
  });
  it.each([3, -32000])(
    "returns unavailable for failed/reverted pool read (%s), never a market-price fallback",
    async (code) => {
      const f = fixture();
      f.failPoolRead(code);
      await expect(f.quote.quote(base)).rejects.toMatchObject({
        code: "QUOTE_UNAVAILABLE",
        status: 409,
      });
      expect(
        f.json.mock.calls.every(
          (c) => !!c[1] || c[0].startsWith("https://li.quest/v1/quote?"),
        ),
      ).toBe(true);
    },
  );
  it.each([
    "0",
    "-1",
    "1e3",
    ".1",
    "1.",
    "1,000",
    "NaN",
    "0.0000000000000000001",
    "9".repeat(100),
  ])("rejects invalid amounts %s", async (amount) => {
    await expect(
      fixture().quote.quote({ ...base, amount }),
    ).rejects.toMatchObject({ code: "QUOTE_AMOUNT_INVALID" });
  });
  it.each([
    ["bsc", "SOL", TOKEN],
    ["solana", "USDT", MINT],
    ["solana", "BNB", MINT],
  ] as const)(
    "rejects unsupported %s payment %s",
    async (chain, payAsset, tokenAddress) => {
      const f = fixture();
      await expect(
        f.quote.quote({ ...base, chain, payAsset, tokenAddress }),
      ).rejects.toMatchObject({ code: "QUOTE_PAY_ASSET_INVALID" });
      expect(f.json).not.toHaveBeenCalled();
    },
  );
  it("keeps RPC outage an explicit error", async () => {
    const f = fixture();
    f.json.mockRejectedValue(new Error("private endpoint"));
    await expect(f.quote.quote(base)).rejects.toMatchObject({
      code: "TOKEN_RPC_ERROR",
    });
  });
});
