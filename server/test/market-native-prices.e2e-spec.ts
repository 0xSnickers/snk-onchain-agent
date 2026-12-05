import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { setupApp } from "../src/common/setup-app";
import { NetworkService } from "../src/common/network.service";
import { MarketModule } from "../src/modules/market/market.module";
import { BawService } from "../src/modules/wallet/baw.service";
import { WalletService } from "../src/modules/wallet/wallet.service";
import { HoldingsService } from "../src/modules/wallet/holdings.service";
import { ChainlinkPriceProvider } from "../src/modules/wallet/chainlink-price.provider";
import { PrismaService } from "../src/prisma/prisma.service";
import type { MarketNativePrices } from "../../packages/contracts/src/index";
import { feedAbi, proxies } from "./chainlink-price.fixture";

describe("GET /api/v1/market/native-prices (isolated Chainlink fixtures)", () => {
  let app: INestApplication;
  const originalBscRpc = process.env.BSC_RPC_URL;
  const originalSolanaRpc = process.env.SOLANA_RPC_URL;

  const bawRun = jest.fn().mockRejectedValue(new Error("CLI forbidden"));
  const walletStatus = jest
    .fn()
    .mockRejectedValue(new Error("wallet status forbidden"));
  const holdingsCurrent = jest
    .fn()
    .mockRejectedValue(new Error("holdings forbidden"));

  let now = Date.now();
  let chainId = "0x38";
  let bnbAnswer = 60000000000n;
  let solAnswer = 15000000000n;
  let bnbAgeSec = 10;
  let solAgeSec = 10;
  let failedProxies = new Set<string>();

  const encodeFeed = (proxy: string, data: string) => {
    const method = feedAbi.parseTransaction({ data })!.name;
    if (method === "decimals") return feedAbi.encodeFunctionResult(method, [8]);
    const isBnb = proxy === proxies.bsc;
    const answer = isBnb ? bnbAnswer : solAnswer;
    const updatedAt = BigInt(
      Math.floor(now / 1000) - (isBnb ? bnbAgeSec : solAgeSec),
    );
    return feedAbi.encodeFunctionResult(method, [
      10n,
      answer,
      updatedAt,
      updatedAt,
      10n,
    ]);
  };

  const network = {
    json: jest.fn(
      async (
        _url: string,
        body: { method: string; params: [{ to: string; data: string }] },
      ) => {
        if (body.method === "eth_chainId") return { result: chainId };
        if (body.method === "eth_blockNumber") return { result: "0x123" };
        if (body.method === "eth_call") {
          const call = body.params[0];
          if (failedProxies.has(call.to))
            throw new Error("Fixture feed unavailable");
          expect(Object.values(proxies)).toContain(call.to);
          return { result: encodeFeed(call.to, call.data) };
        }
        throw new Error(`Unexpected RPC method: ${body.method}`);
      },
    ),
  };

  beforeAll(async () => {
    process.env.BSC_RPC_URL = "https://fixture.example/rpc";
    delete process.env.SOLANA_RPC_URL;
    const module = await Test.createTestingModule({ imports: [MarketModule] })
      .overrideProvider(NetworkService)
      .useValue(network)
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(BawService)
      .useValue({ run: bawRun })
      .overrideProvider(WalletService)
      .useValue({ status: walletStatus })
      .overrideProvider(HoldingsService)
      .useValue({ current: holdingsCurrent })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      if (originalBscRpc === undefined) delete process.env.BSC_RPC_URL;
      else process.env.BSC_RPC_URL = originalBscRpc;
      if (originalSolanaRpc === undefined) delete process.env.SOLANA_RPC_URL;
      else process.env.SOLANA_RPC_URL = originalSolanaRpc;
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    now += 301_000;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    process.env.BSC_RPC_URL = "https://fixture.example/rpc";
    delete process.env.SOLANA_RPC_URL;
    chainId = "0x38";
    bnbAnswer = 60000000000n;
    solAnswer = 15000000000n;
    bnbAgeSec = 10;
    solAgeSec = 10;
    failedProxies = new Set<string>();
  });

  afterEach(() => jest.restoreAllMocks());

  const getPrices = (host = "127.0.0.1:9010") =>
    request(app.getHttpServer())
      .get("/api/v1/market/native-prices")
      .set("Host", host);

  it("returns both official Chainlink USD prices without wallet or SOLANA_RPC_URL and reuses cache", async () => {
    expect(app.get(ChainlinkPriceProvider)).toBeInstanceOf(
      ChainlinkPriceProvider,
    );

    const expected: MarketNativePrices = {
      source: "CHAINLINK",
      quoteChain: "bsc",
      bnbPriceUsd: "600.0",
      solPriceUsd: "150.0",
      fetchedAt: new Date(now).toISOString(),
    };
    const first = await getPrices().expect(200);
    expect(first.headers["cache-control"]).toBe("no-store");
    expect(first.body).toEqual({
      code: 0,
      message: "OK",
      data: expected,
    });
    expect(JSON.stringify(first.body)).not.toContain("fixture.example");
    expect(bawRun).not.toHaveBeenCalled();
    expect(walletStatus).not.toHaveBeenCalled();
    expect(holdingsCurrent).not.toHaveBeenCalled();
    expect(
      network.json.mock.calls.filter(([, b]) => b.method === "eth_chainId"),
    ).toHaveLength(1);
    expect(
      network.json.mock.calls.filter(([, b]) => b.method === "eth_blockNumber"),
    ).toHaveLength(1);

    const callsAfterFirst = network.json.mock.calls.length;
    now += 10_000;
    const cached = await getPrices().expect(200);
    expect(cached.body.data).toMatchObject({
      source: "CHAINLINK",
      quoteChain: "bsc",
      bnbPriceUsd: "600.0",
      solPriceUsd: "150.0",
      fetchedAt: new Date(now).toISOString(),
    });
    expect(network.json).toHaveBeenCalledTimes(callsAfterFirst);

    now += 40_000;
    bnbAnswer = 61550000000n;
    const bnbRefreshed = await getPrices().expect(200);
    expect(bnbRefreshed.body.data).toMatchObject({
      bnbPriceUsd: "615.5",
      solPriceUsd: "150.0",
    });
    expect(
      network.json.mock.calls
        .slice(callsAfterFirst)
        .filter(([, b]) => b.method === "eth_call"),
    ).toHaveLength(1);
  });

  it("returns 200 with bnbPriceUsd=null when only BNB feed fails", async () => {
    failedProxies.add(proxies.bsc);
    const res = await getPrices().expect(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      code: 0,
      message: "OK",
      data: {
        source: "CHAINLINK",
        quoteChain: "bsc",
        bnbPriceUsd: null,
        solPriceUsd: "150.0",
        fetchedAt: new Date(now).toISOString(),
      },
    });
  });

  it("returns 200 with solPriceUsd=null when only SOL feed fails", async () => {
    failedProxies.add(proxies.solana);
    const res = await getPrices().expect(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      code: 0,
      message: "OK",
      data: {
        source: "CHAINLINK",
        quoteChain: "bsc",
        bnbPriceUsd: "600.0",
        solPriceUsd: null,
        fetchedAt: new Date(now).toISOString(),
      },
    });
  });

  it("returns 409 TOKEN_RPC_UNSET when BSC_RPC_URL is missing or blank even after warm cache", async () => {
    await getPrices().expect(200);
    jest.clearAllMocks();

    delete process.env.BSC_RPC_URL;
    const unset = await getPrices().expect(409);
    expect(unset.body).toEqual({
      code: "TOKEN_RPC_UNSET",
      message: "Configure this chain RPC on the local server",
      data: null,
    });

    process.env.BSC_RPC_URL = "   ";
    const blank = await getPrices().expect(409);
    expect(blank.body).toEqual({
      code: "TOKEN_RPC_UNSET",
      message: "Configure this chain RPC on the local server",
      data: null,
    });
    expect(network.json).not.toHaveBeenCalled();
  });

  it("returns 502 NATIVE_PRICES_UNAVAILABLE when RPC is set but both feeds fail or are stale", async () => {
    failedProxies.add(proxies.bsc);
    failedProxies.add(proxies.solana);
    const bothFailed = await getPrices().expect(502);
    expect(bothFailed.body).toEqual({
      code: "NATIVE_PRICES_UNAVAILABLE",
      message: "Official native USD prices are unavailable",
      data: null,
    });
    expect(JSON.stringify(bothFailed.body)).not.toContain("fixture.example");

    failedProxies.clear();
    bnbAgeSec = 121;
    solAgeSec = 1801;
    const bothStale = await getPrices().expect(502);
    expect(bothStale.body).toEqual({
      code: "NATIVE_PRICES_UNAVAILABLE",
      message: "Official native USD prices are unavailable",
      data: null,
    });

    bnbAgeSec = 10;
    solAgeSec = 10;
    chainId = "0x1";
    const wrongChain = await getPrices().expect(502);
    expect(wrongChain.body).toEqual({
      code: "NATIVE_PRICES_UNAVAILABLE",
      message: "Official native USD prices are unavailable",
      data: null,
    });
  });

  it("accepts HTTP loopback RPC fixtures and rejects invalid RPC URLs without outbound calls", async () => {
    process.env.BSC_RPC_URL = "http://127.0.0.1:18545/rpc";
    const ok = await getPrices().expect(200);
    expect(ok.body.data).toMatchObject({
      bnbPriceUsd: "600.0",
      solPriceUsd: "150.0",
    });

    now += 301_000;
    jest.clearAllMocks();
    process.env.BSC_RPC_URL = "http://public-rpc.example/rpc";
    const bad = await getPrices().expect(502);
    expect(bad.body).toEqual({
      code: "NATIVE_PRICES_UNAVAILABLE",
      message: "Official native USD prices are unavailable",
      data: null,
    });
    expect(JSON.stringify(bad.body)).not.toContain("public-rpc.example");
    expect(network.json).not.toHaveBeenCalled();
  });

  it("enforces local-only host guard", async () => {
    const res = await getPrices("public.example").expect(403);
    expect(res.body).toMatchObject({ code: "LOCAL_ONLY", data: null });
  });
});
