import { AppError } from "../src/common/http";
import { fixture, TOKEN, MINT } from "./market-token-quote.fixture";

describe("RPC token lookup", () => {
  const originalBsc = process.env.BSC_RPC_URL;
  const originalSolana = process.env.SOLANA_RPC_URL;
  beforeEach(() => {
    process.env.BSC_RPC_URL = "https://rpc.example/private-fixture";
    process.env.SOLANA_RPC_URL = "https://rpc.example/private-fixture";
  });
  afterAll(() => {
    if (originalBsc === undefined) delete process.env.BSC_RPC_URL;
    else process.env.BSC_RPC_URL = originalBsc;
    if (originalSolana === undefined) delete process.env.SOLANA_RPC_URL;
    else process.env.SOLANA_RPC_URL = originalSolana;
  });
  it("gets BSC symbol and decimals from eth_call, normalizes address and invents no image/pool", async () => {
    const f = fixture();
    const result = await f.lookup.resolve("bsc", "0x" + "AB".repeat(20));
    expect(result).toMatchObject({
      chain: "bsc",
      address: TOKEN,
      symbol: "FIX",
      decimals: 6,
      imageUrl: null,
      pair: null,
      sources: ["BSC_RPC_ERC20", "DEXSCREENER"],
    });
    expect(
      f.json.mock.calls.filter((c) => c[1]?.method === "eth_call"),
    ).toHaveLength(4);
  });
  it("verifies Solana mint owner/type/decimals and reads symbol from on-chain Metaplex metadata", async () => {
    expect(await fixture().lookup.resolve("solana", MINT)).toMatchObject({
      address: MINT,
      decimals: 6,
      symbol: "USDC",
      name: "USD Coin",
      sources: ["SOLANA_RPC_MINT", "SOLANA_RPC_METAPLEX"],
    });
  });
  it("keeps a missing Solana symbol null instead of using marketplace fiction", async () => {
    const f = fixture();
    f.noSolMetadata();
    expect(await f.lookup.resolve("solana", MINT)).toMatchObject({
      symbol: null,
      decimals: 6,
      name: null,
    });
  });
  it.each([
    ["bsc", "0xabc"],
    ["bsc", MINT],
    ["solana", TOKEN],
    ["solana", "1".repeat(44)],
    ["bsc", undefined],
    ["solana", "garbage"],
  ] as const)(
    "rejects malformed / cross-chain %s addresses",
    async (chain, address) => {
      const f = fixture();
      await expect(
        f.lookup.resolve(chain, address as string),
      ).rejects.toMatchObject({ code: "TOKEN_ADDRESS_INVALID" });
      expect(f.json).not.toHaveBeenCalled();
    },
  );
  it("returns not found for no contract, unreadable ERC20, non-mint or wrong owner", async () => {
    const f = fixture();
    f.setCode("0x");
    await expect(f.lookup.resolve("bsc", TOKEN)).rejects.toMatchObject({
      code: "TOKEN_NOT_FOUND",
    });
    expect(f.json.mock.calls.every((c) => !!c[1])).toBe(true);
    const bad = fixture();
    bad.missingSymbol();
    await expect(bad.lookup.resolve("bsc", TOKEN)).rejects.toMatchObject({
      code: "TOKEN_NOT_FOUND",
    });
    const sol = fixture();
    sol.setMintOwner("11111111111111111111111111111111");
    await expect(sol.lookup.resolve("solana", MINT)).rejects.toMatchObject({
      code: "TOKEN_NOT_FOUND",
    });
    const account = fixture();
    account.setMintType("account");
    await expect(account.lookup.resolve("solana", MINT)).rejects.toMatchObject({
      code: "TOKEN_NOT_FOUND",
    });
  });
  it.each([
    "http://remote.example/key",
    "https://user:pass@rpc.example",
    "https://rpc.example/#secret",
    "invalid",
  ])("rejects invalid RPC configuration without leaking it", async (url) => {
    process.env.BSC_RPC_URL = url;
    const f = fixture();
    await expect(f.lookup.resolve("bsc", TOKEN)).rejects.toMatchObject({
      code: "TOKEN_RPC_INVALID",
    });
    expect(f.json).not.toHaveBeenCalled();
  });
  it("distinguishes missing config, wrong network, RPC transport failure and rate limiting", async () => {
    delete process.env.BSC_RPC_URL;
    await expect(fixture().lookup.resolve("bsc", TOKEN)).rejects.toMatchObject({
      code: "TOKEN_RPC_UNSET",
    });
    process.env.BSC_RPC_URL = "https://rpc.example/secret";
    const wrong = fixture();
    wrong.setChain("0x1");
    await expect(wrong.lookup.resolve("bsc", TOKEN)).rejects.toMatchObject({
      code: "TOKEN_RPC_CHAIN_MISMATCH",
    });
    const sol = fixture();
    sol.setGenesis("devnet");
    await expect(sol.lookup.resolve("solana", MINT)).rejects.toMatchObject({
      code: "TOKEN_RPC_CHAIN_MISMATCH",
    });
    const f = fixture();
    f.json.mockRejectedValue(new Error("https://rpc.example/secret"));
    await expect(f.lookup.resolve("bsc", TOKEN)).rejects.toMatchObject({
      code: "TOKEN_RPC_ERROR",
      message: "Chain RPC read failed or timed out",
    });
    f.json.mockRejectedValue(new AppError("UPSTREAM_RATE_LIMITED", "private"));
    await expect(f.lookup.resolve("bsc", TOKEN)).rejects.toMatchObject({
      code: "TOKEN_RPC_RATE_LIMITED",
    });
  });
  it("keeps optional metadata failure separate from chain verification", async () => {
    const f = fixture();
    f.setMetadataDown();
    expect(await f.lookup.resolve("bsc", TOKEN)).toMatchObject({
      imageUrl: null,
      symbol: "FIX",
      sources: ["BSC_RPC_ERC20"],
    });
  });
  it("never guesses decimals when the required ERC20 read is missing", async () => {
    const f = fixture();
    f.missingDecimals();
    await expect(f.lookup.resolve("bsc", TOKEN)).rejects.toMatchObject({
      code: "TOKEN_NOT_FOUND",
    });
  });
  it.each([
    "http://images.example/t.png",
    "https://gmgn.ai/t.png",
    "https://cdn.gmgn.ai./t.png",
    "https://user:pass@images.example/t.png",
    "data:image/svg+xml,xxx",
  ])("rejects untrusted image %s", async (image) => {
    const f = fixture();
    f.setImage(image);
    expect((await f.lookup.resolve("bsc", TOKEN)).imageUrl).toBeNull();
  });
  it("accepts HTTPS image for matching token only", async () => {
    const f = fixture();
    f.setImage("https://images.example/token.png");
    expect((await f.lookup.resolve("bsc", TOKEN)).imageUrl).toBe(
      "https://images.example/token.png",
    );
    expect((await f.lookup.resolve("solana", MINT)).imageUrl).toBeNull();
  });
});
