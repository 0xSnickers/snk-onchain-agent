import { WatchTokenMetadataProvider } from "../src/modules/watch/watch-token-metadata.provider";
import { NetworkService } from "../src/common/network.service";
import { AppError } from "../src/common/http";
import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import { todayFixture, todayOwner, todayMint } from "./watch-today.fixture";
const events = () => parseSolana(todayFixture("buy").tx, todayOwner, "fixture");
describe("watch official token metadata enrichment", () => {
  it("resolves a proven quote mint even when it has no wallet net event", async () => {
    const result = events().filter((e) => e.tokenAddress === todayMint);
    result[0].quoteTokenAddress = "quote-mint-with-zero-net";
    result[0].quoteTokenSymbol = null;
    const json = jest.fn().mockResolvedValue([
      {
        chainId: "solana",
        baseToken: { address: todayMint, symbol: "Joey" },
        info: { imageUrl: "https://cdn.example/base" },
      },
      {
        chainId: "solana",
        baseToken: { address: "quote-mint-with-zero-net", symbol: "QUOTE" },
        info: { imageUrl: "https://cdn.example/quote" },
        priceUsd: "99999",
      },
    ]);
    const before = result[0].quoteAmountUi;
    await new WatchTokenMetadataProvider({
      json,
    } as unknown as NetworkService).enrich("solana", result);
    expect(json.mock.calls[0][0]).toContain("quote-mint-with-zero-net");
    expect(result[0]).toMatchObject({
      quoteTokenSymbol: "QUOTE",
      quoteAmountUi: before,
      valueUsd: null,
    });
    expect(result[0].imageUrl).toBe("https://cdn.example/base");
  });
  it("matches chain and case-sensitive mint, uses base image only, merges requests, and never changes direction/price", async () => {
    const json = jest.fn().mockResolvedValue([
      {
        chainId: "solana",
        baseToken: { address: todayMint, name: "Joey", symbol: "Joey" },
        info: { imageUrl: "https://cdn.dexscreener.com/cms/images/joey" },
        priceUsd: "9999",
      },
    ]);
    const provider = new WatchTokenMetadataProvider({
      json,
    } as unknown as NetworkService);
    const first = events(),
      second = events();
    await Promise.all([
      provider.enrich("solana", first),
      provider.enrich("solana", second),
    ]);
    expect(json).toHaveBeenCalledTimes(1);
    expect(first[0]).toMatchObject({
      tokenSymbol: "Joey",
      tokenName: "Joey",
      imageUrl: "https://cdn.dexscreener.com/cms/images/joey",
      direction: "BUY",
      valueUsd: null,
    });
    expect(first[0].priceQuote).toBe(second[0].priceQuote);
    expect(
      first
        .filter((e) => e.tokenAddress === "native")
        .every((e) => !e.imageUrl),
    ).toBe(true);
  });
  it("uses official profile icon fallback; rejects GMGN, credentials, data URLs and quote images", async () => {
    const json = jest
      .fn()
      .mockResolvedValueOnce([
        { chainId: "bsc", baseToken: { address: todayMint, symbol: "WRONG" } },
        {
          chainId: "solana",
          baseToken: { address: "other", symbol: "OTHER" },
          quoteToken: { address: todayMint, symbol: "Joey" },
          info: { imageUrl: "https://cdn.example/other" },
        },
        {
          chainId: "solana",
          baseToken: { address: todayMint },
          info: { imageUrl: "https://gmgn.ai./x" },
        },
      ])
      .mockResolvedValueOnce([
        {
          chainId: "solana",
          tokenAddress: todayMint,
          icon: "data:image/png,x",
        },
      ])
      .mockResolvedValueOnce([
        {
          chainId: "solana",
          tokenAddress: todayMint,
          icon: "https://cdn.dexscreener.com/icon",
        },
      ]);
    const result = events();
    await new WatchTokenMetadataProvider({
      json,
    } as unknown as NetworkService).enrich("solana", result);
    expect(result[0]).toMatchObject({
      tokenSymbol: "Joey",
      imageUrl: "https://cdn.dexscreener.com/icon",
    });
    expect(json).toHaveBeenCalledTimes(3);
  });
  it("records sanitized provider errors and stops after rate limits without dropping chain events", async () => {
    const json = jest
      .fn()
      .mockRejectedValue(
        new AppError("UPSTREAM_RATE_LIMITED", "secret provider url"),
      );
    const result = events();
    await new WatchTokenMetadataProvider({
      json,
    } as unknown as NetworkService).enrich("solana", result);
    expect(result[0]).toMatchObject({
      direction: "BUY",
      metadataErrorCode: "WATCH_METADATA_RATE_LIMITED",
      tokenSymbol: null,
    });
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(json).toHaveBeenCalledTimes(1);
  });
});
