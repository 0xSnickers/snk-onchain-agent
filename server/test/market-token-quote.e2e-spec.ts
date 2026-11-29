import { lifiQuote, LIFI_ROUTER, LIFI_DATA } from "./market-lifi.fixture";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { setupApp } from "../src/common/setup-app";
import { NetworkService } from "../src/common/network.service";
import { MarketModule } from "../src/modules/market/market.module";
import {
  fixture,
  TOKEN,
  MINT,
  ledgerFixture,
  connectedStatus,
  SOL_RECIPIENT,
} from "./market-token-quote.fixture";
import { BawService } from "../src/modules/wallet/baw.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { WalletService } from "../src/modules/wallet/wallet.service";
import { agentEnv } from "../src/config/agent-env";
import { MarketExecutionProvider } from "../src/modules/market/market-execution.provider";
import { MarketTokenPositionsService } from "../src/modules/market/market-token-positions.service";
import { HoldingsService } from "../src/modules/wallet/holdings.service";

describe("market token/quote HTTP contract (isolated RPC fixtures)", () => {
  let app: INestApplication;
  const f = fixture();
  const run = jest.fn().mockRejectedValue(new Error("CLI forbidden"));
  const status = jest.fn().mockResolvedValue(connectedStatus);
  const originalBsc = process.env.BSC_RPC_URL;
  const originalSolana = process.env.SOLANA_RPC_URL;
  const current = jest.fn().mockResolvedValue({
    ...ledgerFixture,
    chainId: "56",
    failures: [],
    assets: [
      {
        kind: "NATIVE",
        symbol: "BNB",
        contractAddress: null,
        balance: "0.002704393986789378",
        decimals: 18,
      },
    ],
  });
  beforeAll(async () => {
    process.env.BSC_RPC_URL = "https://fixture.example/no-real-network";
    process.env.SOLANA_RPC_URL = "https://fixture.example/no-real-network";
    const module = await Test.createTestingModule({ imports: [MarketModule] })
      .overrideProvider(NetworkService)
      .useValue(f.network)
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(HoldingsService)
      .useValue({ current })
      .overrideProvider(BawService)
      .useValue({ run })
      .overrideProvider(WalletService)
      .useValue({ status })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    if (originalBsc === undefined) delete process.env.BSC_RPC_URL;
    else process.env.BSC_RPC_URL = originalBsc;
    if (originalSolana === undefined) delete process.env.SOLANA_RPC_URL;
    else process.env.SOLANA_RPC_URL = originalSolana;
  });
  const get = (query: object) =>
    request(app.getHttpServer())
      .get("/api/v1/market/token")
      .set("Host", "127.0.0.1:9010")
      .query(query);
  const post = (body: object) =>
    request(app.getHttpServer())
      .post("/api/v1/market/quote")
      .set("Host", "127.0.0.1:9010")
      .send(body);
  const base = {
    chain: "bsc",
    tokenAddress: TOKEN,
    payAsset: "BNB",
    amount: "0.01",
  };
  const swap = (body: object) =>
    request(app.getHttpServer())
      .post("/api/v1/market/swap")
      .set("Host", "127.0.0.1:9010")
      .send(body);
  it("rejects swap confirmation and execution using error envelopes", async () => {
    const input = {
      ...base,
      amount: "0.001",
      confirmationText: "确认兑换 0.001 BNB",
    };
    expect(
      (await swap({ ...input, confirmationText: "wrong" }).expect(409)).body,
    ).toMatchObject({ code: "CONFIRM_REQUIRED", data: null });
    expect((await swap(input).expect(409)).body).toMatchObject({
      code: "EXECUTION_DISABLED",
      data: null,
    });
  });
  it("rejects unknown swap fields and public hosts", async () => {
    await swap({
      ...base,
      confirmationText: "test",
      privateKey: "never-accepted",
    }).expect(400);
    await request(app.getHttpServer())
      .post("/api/v1/market/swap")
      .set("Host", "public.example")
      .send(base)
      .expect(403);
  });
  it("returns successful token and quote envelopes with HTTP 200", async () => {
    const token = await get({ chain: "bsc", address: TOKEN }).expect(200);
    expect(token.body).toMatchObject({
      code: 0,
      message: "OK",
      data: { symbol: "FIX", decimals: 6 },
    });
    const quote = await post(base).expect(200);
    expect(quote.body).toMatchObject({
      code: 0,
      message: "OK",
      data: {
        outAmount: "123.456789",
        source: "BSC_RPC_PANCAKE_V2_GETAMOUNTSOUT",
      },
    });
  });
  it.each([
    { address: TOKEN },
    { chain: "ethereum", address: TOKEN },
    { chain: "bsc", address: TOKEN, extra: true },
  ])(
    "requires explicit supported chain and rejects extra fields",
    async (query) => {
      expect((await get(query).expect(400)).body).toMatchObject({
        code: "VALIDATION_ERROR",
        data: null,
      });
    },
  );
  it.each(["0x123", MINT, "garbage"])(
    "returns TOKEN_ADDRESS_INVALID for %s on BSC",
    async (address) => {
      expect(
        (await get({ chain: "bsc", address }).expect(400)).body,
      ).toMatchObject({ code: "TOKEN_ADDRESS_INVALID", data: null });
      expect(
        (await post({ ...base, tokenAddress: address }).expect(400)).body,
      ).toMatchObject({ code: "TOKEN_ADDRESS_INVALID", data: null });
    },
  );
  it("validates payment and amount without accepting broadcast fields", async () => {
    expect((await post({ ...base, amount: 1 }).expect(400)).body).toMatchObject(
      { code: "QUOTE_AMOUNT_INVALID", data: null },
    );
    expect(
      (await post({ ...base, payAsset: "SOL" }).expect(400)).body,
    ).toMatchObject({ code: "QUOTE_PAY_ASSET_INVALID", data: null });
    expect(
      (await post({ ...base, privateKey: "never-accepted" }).expect(400)).body,
    ).toMatchObject({ code: "VALIDATION_ERROR", data: null });
  });
  it("returns Jupiter quote with no fabricated Solana transaction", async () => {
    const result = await post({
      ...base,
      chain: "solana",
      tokenAddress: MINT,
      payAsset: "SOL",
    }).expect(200);
    expect(result.body).toMatchObject({
      code: 0,
      data: {
        source: "JUPITER_SWAP_V2_ORDER",
        unsignedRoute: {
          available: false,
          reason: "SOLANA_UNSIGNED_ROUTE_UNAVAILABLE",
          recipient: SOL_RECIPIENT,
          transactionBase64: null,
        },
      },
    });
  });
  it("projects Li.Fi venue/source/unsigned transaction through the HTTP contract", async () => {
    const input = { ...base, amount: "0.001" };
    f.setLifi(lifiQuote());
    try {
      const result = await post(input).expect(200);
      expect(result.body).toMatchObject({
        code: 0,
        data: {
          dex: "LIFI",
          venue: "fly",
          source: "LIFI_V1_QUOTE",
          outAmountRaw: "223456789",
          routerOrPool: LIFI_ROUTER,
          unsignedRoute: { to: LIFI_ROUTER, data: LIFI_DATA },
        },
      });
      const failed = await swap({
        ...input,
        confirmationText: "确认兑换 0.001 BNB",
      }).expect(409);
      expect(failed.body).toMatchObject({
        code: "EXECUTION_DISABLED",
        data: null,
      });
    } finally {
      f.setLifi(undefined);
    }
  });
  it("returns a null-data 409 explaining both suppliers when neither is available", async () => {
    f.setPool("0x" + "00".repeat(20));
    try {
      const result = await post(base).expect(409);
      expect(result.body).toMatchObject({
        code: "QUOTE_UNAVAILABLE",
        data: null,
        message: expect.stringMatching(/Li.Fi no route.*PancakeSwap V2/),
      });
    } finally {
      f.setPool("0x" + "cd".repeat(20));
    }
  });
  it.each([false, true])(
    "blocks swaps even with executionEnabled=%s (isolated object only)",
    async (enabled) => {
      const saved = agentEnv.executionEnabled;
      agentEnv.executionEnabled = enabled;
      run.mockClear();
      current.mockClear();
      f.json.mockClear();
      try {
        const result = await swap({
          ...base,
          confirmationText: "确认兑换 0.01 BNB",
        }).expect(409);
        expect(result.body).toMatchObject({
          code: "EXECUTION_DISABLED",
          data: null,
        });
        expect(run).not.toHaveBeenCalled();
        expect(current).not.toHaveBeenCalled();
        expect(f.json).not.toHaveBeenCalled();
        expect(() => app.get(MarketExecutionProvider)).toThrow();
      } finally {
        agentEnv.executionEnabled = saved;
      }
    },
  );
  it.each(["bsc", "solana"])(
    "rejects %s quotes with an old ledger but no connected wallet",
    async (chain) => {
      status.mockResolvedValueOnce({ status: "UNCONNECTED", login: null });
      f.json.mockClear();
      const result = await post(
        chain === "bsc"
          ? base
          : {
              ...base,
              chain,
              tokenAddress: MINT,
              payAsset: "SOL",
            },
      ).expect(409);
      expect(result.body).toMatchObject({
        code: "WALLET_NOT_CONNECTED",
        data: null,
      });
      expect(f.json).not.toHaveBeenCalled();
    },
  );
  it("does not expose positions with or without valid query parameters", async () => {
    for (const query of [{}, { chain: "bsc", address: TOKEN }]) {
      await request(app.getHttpServer())
        .get("/api/v1/market/kline/positions")
        .set("Host", "127.0.0.1:9010")
        .query(query)
        .expect(404);
    }
    expect(() => app.get(MarketTokenPositionsService)).toThrow();
  });
  it("retains local-only access restrictions", async () => {
    const result = await request(app.getHttpServer())
      .post("/api/v1/market/quote")
      .set("Host", "public.example")
      .send(base)
      .expect(403);
    expect(result.body.code).toBe("LOCAL_ONLY");
  });
});
