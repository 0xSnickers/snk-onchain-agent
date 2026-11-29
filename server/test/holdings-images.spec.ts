import { NetworkService } from "../src/common/network.service";
import { HoldingsImagesProvider } from "../src/modules/wallet/holdings-images.provider";
const token = (index: number) => "0x" + index.toString(16).padStart(40, "0");
const pair = (
  address: string,
  url: string,
  chainId = "bsc",
  liquidity = 1,
) => ({
  chainId,
  baseToken: { address },
  info: { imageUrl: url },
  liquidity: { usd: liquidity },
});
function provider(json: jest.Mock) {
  return new HoldingsImagesProvider({ json } as unknown as NetworkService);
}

describe("holdings public images", () => {
  afterEach(() => jest.restoreAllMocks());
  it("cleans HTTPS, blocks GMGN including subdomains, matches chain and base address", async () => {
    const json = jest
      .fn()
      .mockResolvedValue({
        pairs: [
          pair(
            token(1).toUpperCase().replace("0X", "0x"),
            "https://cdn.dexscreener.com/token/a.png",
          ),
          pair(token(2), "https://gmgn.ai./logo.png"),
          pair(token(3), "https://img.gmgn.ai/logo.png"),
          pair(token(4), "http://example.com/a.png"),
          pair(token(5), "https://user:pass@example.com/a.png"),
          pair(token(6), "https://example.com/wrong-chain.png", "ethereum"),
          {
            ...pair(token(99), "https://example.com/quote.png"),
            quoteToken: { address: token(7) },
          },
          pair(token(8), "https://example.com/low.png", "bsc", 1),
          pair(token(8), "https://example.com/high.png", "bsc", 100),
        ],
      });
    const result = await provider(json).resolve(
      "bsc",
      Array.from({ length: 8 }, (_, i) => token(i + 1)),
    );
    expect(result.images.get(token(1))).toBe(
      "https://cdn.dexscreener.com/token/a.png",
    );
    for (let i = 2; i <= 7; i++) expect(result.images.get(token(i))).toBeNull();
    expect(result.images.get(token(8))).toBe("https://example.com/high.png");
    expect(result.failures).toEqual([]);
  });
  it("batches 78 addresses, caps global concurrency at two and merges pending calls", async () => {
    let active = 0,
      maxActive = 0;
    const json = jest.fn(async () => {
      maxActive = Math.max(maxActive, ++active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return { pairs: [] };
    });
    const service = provider(json);
    const addresses = Array.from({ length: 78 }, (_, i) => token(i));
    await Promise.all([
      service.resolve("bsc", addresses),
      service.resolve("bsc", addresses),
    ]);
    expect(json).toHaveBeenCalledTimes(3);
    expect(maxActive).toBe(2);
    expect(
      json.mock.calls.map(
        (call) =>
          (call as unknown as [string])[0].split("/").pop()!.split(",").length,
      ),
    ).toEqual([30, 30, 18]);
    await service.resolve("bsc", addresses);
    expect(json).toHaveBeenCalledTimes(3);
  });
  it("caches logos for 24h, misses for 1h, errors for 60s and keeps errors explicit", async () => {
    let now = 0;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    const json = jest
      .fn()
      .mockResolvedValue({
        pairs: [pair(token(1), "https://example.com/logo.png")],
      });
    const service = provider(json);
    await service.resolve("bsc", [token(1), token(2)]);
    now = 60 * 60 * 1000 + 1;
    await service.resolve("bsc", [token(1), token(2)]);
    expect(json).toHaveBeenCalledTimes(2);
    expect(json.mock.calls[1][0]).toContain(token(2));
    expect(json.mock.calls[1][0]).not.toContain(token(1));
    now = 24 * 60 * 60 * 1000 + 1;
    await service.resolve("bsc", [token(1)]);
    expect(json).toHaveBeenCalledTimes(3);
    json.mockRejectedValue(new Error("private upstream details"));
    const failed = await service.resolve("bsc", [token(3)]);
    expect(failed.images.get(token(3))).toBeNull();
    expect(failed.failures).toEqual([
      {
        chain: "bsc",
        address: token(3),
        code: "HOLDINGS_IMAGES_UNAVAILABLE",
        message: "DEX Screener image metadata unavailable",
      },
    ]);
    await service.resolve("bsc", [token(3)]);
    expect(json).toHaveBeenCalledTimes(4);
    now += 60001;
    await service.resolve("bsc", [token(3)]);
    expect(json).toHaveBeenCalledTimes(5);
  });
  it("separates chain caches and retains Solana case", async () => {
    const json = jest.fn().mockResolvedValue({ pairs: [] });
    const service = provider(json);
    await service.resolve("bsc", [token(1)]);
    await service.resolve("ethereum", [token(1)]);
    await service.resolve("solana", ["Abc", "abc"]);
    expect(json).toHaveBeenCalledTimes(3);
    expect(json.mock.calls[2][0]).toContain("Abc,abc");
  });
  it("distinguishes malformed payload from valid no-pair results", async () => {
    const json = jest
      .fn()
      .mockResolvedValueOnce({ pairs: null })
      .mockResolvedValueOnce({});
    const service = provider(json);
    expect((await service.resolve("bsc", [token(1)])).failures).toEqual([]);
    expect((await service.resolve("bsc", [token(2)])).failures[0].code).toBe(
      "HOLDINGS_IMAGES_INVALID_RESPONSE",
    );
  });
});
