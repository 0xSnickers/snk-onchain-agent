import { ConnectedHoldingsProvider } from "../src/modules/wallet/connected-holdings.provider";
import { MarketRpcProvider } from "../src/modules/market/market-rpc.provider";
import { NetworkService } from "../src/common/network.service";

const address = "0x" + "ab".repeat(20);
const solana = "So11111111111111111111111111111111111111112";
function fixture() {
  const rpc = {
    bscBlock: jest.fn().mockResolvedValue("0x123"),
    solanaMainnet: jest.fn().mockResolvedValue(undefined),
    read: jest.fn().mockResolvedValue("0xde0b6b3a7640000"),
  };
  return {
    rpc,
    provider: new ConnectedHoldingsProvider(
      rpc as unknown as MarketRpcProvider,
    ),
  };
}
describe("verified native balances", () => {
  it("reads BNB at the chain-checked block and preserves wei precision", async () => {
    const f = fixture();
    f.rpc.read.mockResolvedValue("0xde0b6b3a7640001");
    expect(await f.provider.native("bsc", address)).toMatchObject({
      kind: "NATIVE",
      symbol: "BNB",
      balance: "1.000000000000000001",
      decimals: 18,
      valueUsd: null,
      imageUrl: null,
    });
    expect(f.rpc.bscBlock).toHaveBeenCalled();
    expect(f.rpc.read).toHaveBeenCalledWith("bsc", "eth_getBalance", [
      address,
      "0x123",
    ]);
  });
  it("uses the coordinator's checked BSC block without another chain validation", async () => {
    const f = fixture();
    await f.provider.native("bsc", address, "0x456");
    expect(f.rpc.bscBlock).not.toHaveBeenCalled();
    expect(f.rpc.read).toHaveBeenCalledWith("bsc", "eth_getBalance", [
      address,
      "0x456",
    ]);
  });
  it("reads finalized SOL for the actual Solana address after mainnet verification", async () => {
    const f = fixture();
    f.rpc.read.mockResolvedValue({ value: 1234567891 });
    expect(await f.provider.native("solana", solana)).toMatchObject({
      symbol: "SOL",
      balance: "1.234567891",
      decimals: 9,
    });
    expect(f.rpc.solanaMainnet).toHaveBeenCalled();
    expect(f.rpc.read).toHaveBeenCalledWith("solana", "getBalance", [
      solana,
      { commitment: "finalized" },
    ]);
    expect(f.rpc.bscBlock).not.toHaveBeenCalled();
  });
  it("returns verified zero rather than omitting the native asset", async () => {
    const f = fixture();
    f.rpc.read.mockResolvedValue("0x0");
    expect((await f.provider.native("bsc", address)).balance).toBe("0.0");
    f.rpc.read.mockResolvedValue({ value: 0 });
    expect((await f.provider.native("solana", solana)).balance).toBe("0.0");
  });
  it.each([null, "0x", "NaN", "0x-1", 1, "0x" + "f".repeat(65)])(
    "rejects malformed BNB balance %j",
    async (value) => {
      const f = fixture();
      f.rpc.read.mockResolvedValue(value);
      await expect(f.provider.native("bsc", address)).rejects.toMatchObject({
        code: "ASSETS_UNAVAILABLE",
      });
    },
  );
  it.each([
    null,
    {},
    { value: -1 },
    { value: 1.5 },
    { value: "1" },
    { value: Number.MAX_SAFE_INTEGER + 1 },
  ])("rejects malformed/imprecise lamports %j", async (value) => {
    const f = fixture();
    f.rpc.read.mockResolvedValue(value);
    await expect(f.provider.native("solana", solana)).rejects.toMatchObject({
      code: "ASSETS_UNAVAILABLE",
    });
  });
  it("propagates RPC configuration, chain mismatch, rate limits and network errors without URLs", async () => {
    const old = process.env.BSC_RPC_URL;
    const network = { json: jest.fn() };
    const provider = new ConnectedHoldingsProvider(
      new MarketRpcProvider(network as unknown as NetworkService),
    );
    try {
      delete process.env.BSC_RPC_URL;
      await expect(provider.native("bsc", address)).rejects.toMatchObject({
        code: "TOKEN_RPC_UNSET",
      });
      process.env.BSC_RPC_URL = "https://rpc.example/private-key-do-not-print";
      network.json.mockResolvedValue({ result: "0x1" });
      await expect(provider.native("bsc", address)).rejects.toMatchObject({
        code: "TOKEN_RPC_CHAIN_MISMATCH",
      });
      network.json.mockResolvedValue({
        error: { code: 429, message: process.env.BSC_RPC_URL },
      });
      await expect(provider.native("bsc", address)).rejects.toMatchObject({
        code: "TOKEN_RPC_RATE_LIMITED",
        message: "Chain RPC rate limited; retry later",
      });
      network.json.mockRejectedValue(new Error(process.env.BSC_RPC_URL));
      await expect(provider.native("bsc", address)).rejects.toMatchObject({
        code: "TOKEN_RPC_ERROR",
        message: "Chain RPC read failed or timed out",
      });
    } finally {
      if (old === undefined) delete process.env.BSC_RPC_URL;
      else process.env.BSC_RPC_URL = old;
    }
  });
});
