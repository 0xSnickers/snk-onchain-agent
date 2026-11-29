import { MarketRpcProvider } from "../src/modules/market/market-rpc.provider";
import { NetworkService } from "../src/common/network.service";
import { AppError } from "../src/common/http";

// Synthetic endpoint only; never read or print configured live endpoints.
describe("bounded read-only market RPC retries", () => {
  const old = process.env.BSC_RPC_URL;
  beforeEach(() => {
    process.env.BSC_RPC_URL = "https://rpc.example/fixture";
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    if (old === undefined) delete process.env.BSC_RPC_URL;
    else process.env.BSC_RPC_URL = old;
  });
  const fixture = () => {
    const json = jest.fn();
    return {
      json,
      rpc: new MarketRpcProvider({ json } as unknown as NetworkService),
    };
  };
  it.each(["network", "timeout", "json-rpc limit", "HTTP limit"])(
    "retries %s once after 300ms within a shared 10s budget",
    async (kind) => {
      const f = fixture();
      if (kind === "json-rpc limit")
        f.json.mockResolvedValueOnce({ error: { code: -32005 } });
      else
        f.json.mockRejectedValueOnce(
          kind === "HTTP limit"
            ? new AppError("UPSTREAM_RATE_LIMITED", "limited")
            : new DOMException(
                "fixture failure",
                kind === "timeout" ? "TimeoutError" : "NetworkError",
              ),
        );
      f.json.mockResolvedValueOnce({ result: "0x1" });
      const timeout = jest.spyOn(AbortSignal, "timeout");
      const result = f.rpc.read("bsc", "eth_blockNumber", []);
      await jest.advanceTimersByTimeAsync(299);
      expect(f.json).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);
      expect(await result).toBe("0x1");
      expect(f.json).toHaveBeenCalledTimes(2);
      expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([10000, 9700]);
    },
  );
  it("stops after the retry and returns a sanitized error", async () => {
    const f = fixture();
    f.json.mockRejectedValue(new Error("fixture upstream details"));
    const result = expect(
      f.rpc.read("bsc", "eth_blockNumber", []),
    ).rejects.toMatchObject({
      code: "TOKEN_RPC_ERROR",
      message: "Chain RPC read failed or timed out",
    });
    await jest.advanceTimersByTimeAsync(300);
    await result;
    expect(f.json).toHaveBeenCalledTimes(2);
  });
  it("does not add a second long timeout when the first consumes the budget", async () => {
    const f = fixture();
    f.json.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10000));
      throw new DOMException("fixture timeout", "TimeoutError");
    });
    const result = expect(
      f.rpc.read("bsc", "eth_blockNumber", []),
    ).rejects.toMatchObject({ code: "TOKEN_RPC_ERROR" });
    await jest.advanceTimersByTimeAsync(10000);
    await result;
    expect(f.json).toHaveBeenCalledTimes(1);
  });
  it("does not retry contract reverts, wrong chains or invalid configuration", async () => {
    const f = fixture();
    f.json.mockResolvedValue({ error: { code: 3 } });
    await expect(f.rpc.read("bsc", "eth_call", [])).rejects.toMatchObject({
      code: "TOKEN_RPC_REVERT",
    });
    expect(f.json).toHaveBeenCalledTimes(1);
    f.json.mockResolvedValue({ result: "0x1" });
    await expect(f.rpc.bscBlock()).rejects.toMatchObject({
      code: "TOKEN_RPC_CHAIN_MISMATCH",
    });
    expect(f.json).toHaveBeenCalledTimes(2);
    process.env.BSC_RPC_URL = "http://rpc.example/invalid";
    await expect(f.rpc.read("bsc", "eth_call", [])).rejects.toMatchObject({
      code: "TOKEN_RPC_INVALID",
    });
    expect(f.json).toHaveBeenCalledTimes(2);
  });
});
