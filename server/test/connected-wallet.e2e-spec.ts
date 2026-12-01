import { feedResult, proxies } from "./chainlink-price.fixture";
import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { WalletModule } from "../src/modules/wallet/wallet.module";
import { WalletIdentityService } from "../src/modules/wallet/wallet-identity.service";
import { BawService } from "../src/modules/wallet/baw.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { NetworkService } from "../src/common/network.service";
import { setupApp } from "../src/common/setup-app";
import { AppError } from "../src/common/http";
import * as delegation from "../src/modules/wallet/wallet-delegation";

const address = "0x" + "ab".repeat(20);
const legacy = "0x" + "cd".repeat(20);
const solana = "So11111111111111111111111111111111111111112";
describe("workbench current wallet HTTP source", () => {
  let app: INestApplication;
  let state = "UNCONNECTED";
  let addresses = [
    { binanceChainId: "56", chainName: "BSC", address },
    { binanceChainId: "CT_501", chainName: "Solana", address: solana },
  ];
  const run = jest.fn(async (command: string) => {
    if (command === "status") return { status: state };
    if (command === "address")
      return { addresses, sessionToken: "fixture-secret" };
    throw new Error("No state-changing CLI calls allowed");
  });
  let balanceUnavailable = false;
  let feedUnavailable = false;
  let failedProxy: string | null = null;
  const network = {
    json: jest.fn(
      async (
        _url: string,
        body: { method: string; params: [{ to: string; data: string }] },
      ) => {
        if (balanceUnavailable && body.method === "eth_getBalance")
          throw new Error("Fixture transient balance failure");
        if (body.method === "eth_call") {
          const call = body.params[0];
          if (feedUnavailable || call.to === failedProxy)
            throw new Error("Feed unavailable");
          expect(Object.values(proxies)).toContain(call.to);
          return {
            result: feedResult(
              call.data,
              call.to === proxies.bsc ? 60000000000n : 15000000000n,
            ),
          };
        }
        const result: Record<string, unknown> = {
          eth_chainId: "0x38",
          eth_blockNumber: "0x123",
          eth_getBalance: "0xde0b6b3a7640000",
          getGenesisHash: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
          getBalance: { value: 2000000001 },
        };
        if (!(body.method in result)) throw new Error("Unexpected RPC method");
        return { result: result[body.method] };
      },
    ),
  };
  const db = {
    executorSession: { findFirst: jest.fn().mockResolvedValue({ id: "w1" }) },
  };
  let originalBscRpcUrl: string | undefined;
  let originalSolanaRpcUrl: string | undefined;
  let now = Date.now();
  beforeAll(async () => {
    originalBscRpcUrl = process.env.BSC_RPC_URL;
    originalSolanaRpcUrl = process.env.SOLANA_RPC_URL;
    process.env.BSC_RPC_URL = "https://fixture.example/rpc";
    process.env.SOLANA_RPC_URL = "https://fixture.example/rpc";
    const module = await Test.createTestingModule({ imports: [WalletModule] })
      .overrideProvider(BawService)
      .useValue({ run })
      .overrideProvider(PrismaService)
      .useValue(db)
      .overrideProvider(NetworkService)
      .useValue(network)
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
  });
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      if (originalBscRpcUrl === undefined) delete process.env.BSC_RPC_URL;
      else process.env.BSC_RPC_URL = originalBscRpcUrl;
      if (originalSolanaRpcUrl === undefined) delete process.env.SOLANA_RPC_URL;
      else process.env.SOLANA_RPC_URL = originalSolanaRpcUrl;
    }
  });
  beforeEach(() => {
    jest.clearAllMocks();
    now += 3000;
    jest.spyOn(Date, "now").mockImplementation(() => now);
  });
  afterEach(() => jest.restoreAllMocks());
  const api = () => request(app.getHttpServer());
  it("rejects unconnected identity and holdings even with an existing delegated scope", async () => {
    const ledger = jest
      .spyOn(delegation, "readLedger")
      .mockImplementation(() => {
        throw new Error("ledger forbidden");
      });
    for (const path of [
      "identity",
      "identity?walletScope=EVM:" + legacy,
      "holdings",
      "holdings?chain=solana",
    ]) {
      const result = await api()
        .get("/api/v1/wallet/" + path)
        .expect(409);
      expect(result.body).toMatchObject({
        code: "WALLET_NOT_CONNECTED",
        data: null,
      });
      expect(JSON.stringify(result.body)).not.toContain(legacy);
    }
    expect(ledger).not.toHaveBeenCalled();
    expect(db.executorSession.findFirst).not.toHaveBeenCalled();
    expect(network.json).not.toHaveBeenCalled();
  });
  it("uses BSC/Solana status addresses and no delegation/ledger candidates", async () => {
    state = "CONNECTED";
    for (const chain of ["bsc", "solana"]) {
      const status = (await api().get("/api/v1/wallet/status").expect(200)).body
        .data;
      const identity = await api()
        .get("/api/v1/wallet/identity?chain=" + chain)
        .expect(200);
      const holdings = await api()
        .get("/api/v1/wallet/holdings?chain=" + chain)
        .expect(200);
      expect(
        status.addresses.some(
          (a: { address: string }) => a.address === identity.body.data.address,
        ),
      ).toBe(true);
      expect(holdings.body.data.address).toBe(identity.body.data.address);
      expect(holdings.body.data).toMatchObject({
        coverage: "NATIVE_ONLY",
        addressSource: "WALLET_STATUS_ADDRESSES",
        stale: false,
        refreshError: null,
        maxAgeMs: 180_000,
      });
      expect(holdings.body.data.assets).toHaveLength(1);
      expect(holdings.body.data.assets[0]).toMatchObject({
        symbol: chain === "bsc" ? "BNB" : "SOL",
        balance: chain === "bsc" ? "1.0" : "2.000000001",
        valueUsd: chain === "bsc" ? "600.0" : "300.00000015",
      });
      expect(holdings.body.data.bnbPriceUsd).toBe("600.0");
      expect(holdings.body.data.solPriceUsd).toBe("150.0");
      if (chain === "bsc") {
        for (const method of [
          "eth_chainId",
          "eth_blockNumber",
          "eth_getBalance",
        ])
          expect(
            network.json.mock.calls.filter(
              ([, body]) => body.method === method,
            ),
          ).toHaveLength(1);
      } else {
        expect(
          network.json.mock.calls.filter(
            ([, body]) => body.method === "getGenesisHash",
          ),
        ).toHaveLength(1);
      }
      expect(holdings.headers["cache-control"]).toBe("no-store");
      expect(identity.headers["cache-control"]).toBe("no-store");
      expect(JSON.stringify(holdings.body)).not.toContain("fixture-secret");
    }
    expect(db.executorSession.findFirst).not.toHaveBeenCalled();
    expect(
      (
        await api()
          .get("/api/v1/wallet/identity?walletScope=EVM:" + legacy)
          .expect(409)
      ).body.code,
    ).toBe("WALLET_CHANGED");
    expect(
      (
        await api()
          .get("/api/v1/wallet/identity?walletScope=EVM:" + address)
          .expect(200)
      ).body.data.address,
    ).toBe(address);
  });
  it("returns both real balances when the BSC feed calls fail", async () => {
    state = "CONNECTED";
    now += 301000;
    feedUnavailable = true;
    try {
      for (const chain of ["bsc", "solana"]) {
        const result = await api()
          .get("/api/v1/wallet/holdings?chain=" + chain)
          .expect(200);
        expect(result.body.data).toMatchObject({
          coverage: "NATIVE_ONLY",
          bnbPriceUsd: null,
          solPriceUsd: null,
          assets: [
            {
              balance: chain === "bsc" ? "1.0" : "2.000000001",
              valueUsd: null,
            },
          ],
        });
      }
    } finally {
      feedUnavailable = false;
    }
  });
  it.each(["bsc", "solana"] as const)(
    "keeps the other official quote and real balances when only %s feed fails",
    async (failed) => {
      state = "CONNECTED";
      now += 301000;
      failedProxy = proxies[failed];
      try {
        for (const chain of ["bsc", "solana"]) {
          const result = await api()
            .get("/api/v1/wallet/holdings?chain=" + chain)
            .expect(200);
          expect(result.body.data).toMatchObject({
            bnbPriceUsd: failed === "bsc" ? null : "600.0",
            solPriceUsd: failed === "solana" ? null : "150.0",
            assets: [
              {
                balance: chain === "bsc" ? "1.0" : "2.000000001",
                valueUsd:
                  chain === failed
                    ? null
                    : chain === "bsc"
                      ? "600.0"
                      : "300.00000015",
              },
            ],
          });
          expect(result.body.data.assets).toHaveLength(1);
        }
      } finally {
        failedProxy = null;
      }
    },
  );
  it("serves HTTP 200 last-good with original timestamp on an isolated transient RPC failure", async () => {
    const first = (
      await api().get("/api/v1/wallet/holdings?chain=bsc").expect(200)
    ).body.data;
    now += 180001;
    balanceUnavailable = true;
    try {
      const fallback = await api()
        .get("/api/v1/wallet/holdings?chain=bsc")
        .expect(200);
      expect(fallback.body.data).toEqual({
        ...first,
        stale: true,
        refreshError: "TOKEN_RPC_ERROR",
      });
      expect(
        network.json.mock.calls.filter(
          ([, body]) => body.method === "eth_getBalance",
        ),
      ).toHaveLength(2);
      const count = network.json.mock.calls.length;
      expect(
        (await api().get("/api/v1/wallet/holdings?chain=bsc").expect(200)).body
          .data,
      ).toEqual(fallback.body.data);
      expect(network.json).toHaveBeenCalledTimes(count);
    } finally {
      balanceUnavailable = false;
    }
  });
  it("does not serve a cached balance after disconnect or when a chain address disappears", async () => {
    state = "UNCONNECTED";
    await api().get("/api/v1/wallet/holdings").expect(409);
    state = "CONNECTED";
    now += 3000;
    const prior = addresses;
    addresses = [];
    try {
      expect(
        (await api().get("/api/v1/wallet/holdings").expect(409)).body.code,
      ).toBe("WALLET_ADDRESS_MISSING");
    } finally {
      addresses = prior;
    }
  });
  it("propagates CLI upstream failures and keeps overview fail-closed", async () => {
    run.mockRejectedValueOnce(
      new AppError("NETWORK_ERROR", "network unavailable"),
    );
    expect(
      (await api().get("/api/v1/wallet/identity").expect(502)).body,
    ).toMatchObject({ code: "NETWORK_ERROR", data: null });
    expect(
      (await api().get("/api/v1/wallet/overview").expect(409)).body.code,
    ).toBe("WALLET_DELEGATED");
  });
  it("rejects invalid chains and arbitrary request fields", async () => {
    for (const path of [
      "identity?chain=eth",
      "holdings?chain=eth",
      "holdings?address=" + legacy,
      "identity?unexpected=1",
    ])
      expect(
        (
          await api()
            .get("/api/v1/wallet/" + path)
            .expect(400)
        ).body.code,
      ).toBe("VALIDATION_ERROR");
  });
  it("preserves historical delegated identities without using them for current wallet endpoints", async () => {
    const identity = await app
      .get(WalletIdentityService)
      .current("EVM:" + legacy);
    expect(identity).toMatchObject({ scope: "EVM:" + legacy, address: legacy });
    expect(db.executorSession.findFirst).toHaveBeenCalledWith({
      where: { walletScope: "EVM:" + legacy },
    });
    state = "UNCONNECTED";
    await api()
      .get("/api/v1/wallet/identity?walletScope=EVM:" + legacy)
      .expect(409);
  });
});
