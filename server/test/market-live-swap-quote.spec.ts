import { AppError } from "../src/common/http";
import { WRAPPED_SOL } from "../src/modules/market/jupiter-quote.provider";
import { SWAP_ABI } from "../src/modules/market/market-unsigned-route.provider";
import {
  PANCAKE_ROUTER,
  BSC_USDT,
  WBNB,
} from "../src/modules/market/pancake-quote.provider";
import * as ledger from "../src/modules/wallet/wallet-delegation";
import {
  fixture,
  TOKEN,
  MINT,
  RECIPIENT,
  SOL_RECIPIENT,
} from "./market-token-quote.fixture";

describe("live swap quote adapters (all upstreams mocked)", () => {
  const saved = {
    bsc: process.env.BSC_RPC_URL,
    sol: process.env.SOLANA_RPC_URL,
  };
  beforeEach(() => {
    process.env.BSC_RPC_URL = "https://fixture.example/rpc";
    process.env.SOLANA_RPC_URL = "https://fixture.example/rpc";
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => {
    if (saved.bsc === undefined) delete process.env.BSC_RPC_URL;
    else process.env.BSC_RPC_URL = saved.bsc;
    if (saved.sol === undefined) delete process.env.SOLANA_RPC_URL;
    else process.env.SOLANA_RPC_URL = saved.sol;
  });
  const sol = {
    chain: "solana",
    tokenAddress: MINT,
    payAsset: "SOL",
    amount: "0.01",
    slippage: "0.5",
  } as const;
  const bsc = {
    chain: "bsc",
    tokenAddress: TOKEN,
    payAsset: "BNB",
    amount: "0.001",
    slippage: "0.5",
  } as const;
  const order = {
    inputMint: WRAPPED_SOL,
    outputMint: MINT,
    inAmount: "10000000",
    outAmount: "1234567",
    otherAmountThreshold: "1228394",
    router: "metis",
    transaction: null,
  };
  it.each([
    ["0.2", "20"],
    ["0.5", "50"],
    ["1.0", "100"],
  ] as const)(
    "maps Jupiter V2 order at %s%% with no taker/key/execute",
    async (slippage, bps) => {
      const f = fixture();
      const q = await f.quote.quote({ ...sol, slippage });
      expect(q).toMatchObject({
        dex: "JUPITER",
        source: "JUPITER_SWAP_V2_ORDER",
        routerOrPool: "metis",
        outAmount: "1.234567",
        outAmountRaw: "1234567",
        minOutAmount: "1.228394",
        pairAddress: "",
        path: [WRAPPED_SOL, MINT],
        blockNumber: "321",
        feeAmount: null,
        unsignedRoute: {
          available: false,
          reason: "SOLANA_UNSIGNED_ROUTE_UNAVAILABLE",
          recipient: SOL_RECIPIENT,
          transactionBase64: null,
        },
      });
      const calls = f.json.mock.calls.filter(([url]) =>
        url.includes("api.jup.ag"),
      );
      expect(calls).toHaveLength(1);
      const url = new URL(calls[0][0]);
      expect(url.origin + url.pathname).toBe(
        "https://api.jup.ag/swap/v2/order",
      );
      expect([...url.searchParams.entries()]).toEqual([
        ["inputMint", WRAPPED_SOL],
        ["outputMint", MINT],
        ["amount", "10000000"],
        ["slippageBps", bps],
      ]);
      expect(calls[0]).toHaveLength(1);
      expect(f.json.mock.calls.slice(0, -1).every((c) => !!c[1])).toBe(true);
    },
  );
  it("does not invent missing threshold, slot or fee, and projects no raw response", async () => {
    const f = fixture();
    f.setJupiter({
      ...order,
      otherAmountThreshold: undefined,
      secretBlob: "never-project",
    });
    const q = await f.quote.quote(sol);
    expect(q.minOutAmount).toBeNull();
    expect(q.blockNumber).toBe("");
    expect(q.feeAmount).toBeNull();
    expect(JSON.stringify(q)).not.toContain("never-project");
  });
  it.each([
    [WRAPPED_SOL, "0.000008529"],
    [MINT, "0.008529"],
  ])(
    "maps only proven platformFee amounts in verified mint units: %s",
    async (feeMint, expected) => {
      const f = fixture();
      f.setJupiter({ ...order, platformFee: { amount: "8529", feeMint } });
      expect(await f.quote.quote(sol)).toMatchObject({
        feeAmount: expected,
        feeAsset: feeMint,
      });
    },
  );
  it.each([
    "UPSTREAM_RATE_LIMITED",
    "UPSTREAM_HTTP_ERROR",
    "UPSTREAM_UNAVAILABLE",
  ])("sanitizes Jupiter %s", async (code) => {
    const f = fixture();
    f.failJupiter(new AppError(code, "private URL/key"));
    await expect(f.quote.quote(sol)).rejects.toMatchObject({
      code:
        code === "UPSTREAM_RATE_LIMITED"
          ? "QUOTE_UPSTREAM_RATE_LIMITED"
          : "QUOTE_UPSTREAM_UNAVAILABLE",
      status: 502,
    });
  });
  it.each([
    {},
    { outAmount: "0" },
    { outAmount: "1e8" },
    { inAmount: "1" },
    { inputMint: MINT },
    { outputMint: WRAPPED_SOL },
    { router: "" },
    { otherAmountThreshold: "99999999999" },
    { errorCode: 2 },
  ])("rejects empty/mismatched/invalid routes: %j", async (change) => {
    const f = fixture();
    f.setJupiter(Object.keys(change).length ? { ...order, ...change } : {});
    await expect(f.quote.quote(sol)).rejects.toMatchObject({
      code: "QUOTE_UNAVAILABLE",
    });
  });
  it.each(["0", "-1", "1e3", "0.0000000001", "18446744073.709551616"])(
    "rejects invalid lamports %s before Jupiter",
    async (amount) => {
      const f = fixture();
      await expect(f.quote.quote({ ...sol, amount })).rejects.toMatchObject({
        code: "QUOTE_AMOUNT_INVALID",
      });
      expect(
        f.json.mock.calls.some(([url]) => url.includes("api.jup.ag")),
      ).toBe(false);
    },
  );
  it("rejects cross-chain addresses before any upstream", async () => {
    const f = fixture();
    await expect(
      f.quote.quote({ ...sol, tokenAddress: TOKEN }),
    ).rejects.toMatchObject({ code: "TOKEN_ADDRESS_INVALID" });
    await expect(
      f.quote.quote({ ...bsc, tokenAddress: MINT }),
    ).rejects.toMatchObject({ code: "TOKEN_ADDRESS_INVALID" });
    expect(f.json).not.toHaveBeenCalled();
  });
  it("encodes BNB value, minimum, path, connected recipient and short deadline", async () => {
    const q = await fixture().quote.quote(bsc);
    const route = q.unsignedRoute!;
    expect(route).toMatchObject({
      available: true,
      kind: "EVM_CALL",
      to: PANCAKE_ROUTER,
      valueWei: "1000000000000000",
      recipient: RECIPIENT,
      minOutAmountRaw: "122839505",
    });
    const decoded = SWAP_ABI.decodeFunctionData(
      "swapExactETHForTokens",
      route.data!,
    );
    expect(decoded[0]).toBe(122839505n);
    expect(Array.from(decoded[1], (a) => String(a).toLowerCase())).toEqual([
      WBNB,
      TOKEN,
    ]);
    expect(String(decoded[2]).toLowerCase()).toBe(RECIPIENT);
    expect(decoded[3]).toBe(BigInt(route.deadline!));
    expect(route.deadline! * 1000).toBeLessThanOrEqual(Date.parse(q.expiresAt));
  });
  it("encodes USDT without pretending approve was sent", async () => {
    const q = await fixture().quote.quote({ ...bsc, payAsset: "USDT" });
    const route = q.unsignedRoute!;
    const decoded = SWAP_ABI.decodeFunctionData(
      "swapExactTokensForTokens",
      route.data!,
    );
    expect(decoded[0]).toBe(1000n); // fixture RPC verifies 6 decimals
    expect(route.valueWei).toBe("0");
    expect(Array.from(decoded[2], (a) => String(a).toLowerCase())).toEqual([
      BSC_USDT,
      TOKEN,
    ]);
    expect(route.warning).toContain(`spender=${PANCAKE_ROUTER}`);
    expect(route.warning).toContain("does not send approve");
  });
  it("quotes for the connected wallet even when the historical ledger is missing", async () => {
    const f = fixture();
    const readLedger = jest
      .spyOn(ledger, "readLedger")
      .mockImplementation(() => {
        throw new AppError("LEDGER_MISSING", "missing", 409);
      });
    expect((await f.quote.quote(bsc)).unsignedRoute?.recipient).toBe(RECIPIENT);
    expect(readLedger).not.toHaveBeenCalled();
  });
});
