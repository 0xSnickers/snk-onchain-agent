import { MarketRpcProvider } from "../src/modules/market/market-rpc.provider";
import { feedAbi, feedResult, proxies } from "./chainlink-price.fixture";
import { execFile } from "node:child_process";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { WalletModule } from "../src/modules/wallet/wallet.module";
import { ConnectedHoldingsProvider } from "../src/modules/wallet/connected-holdings.provider";
import { PrismaService } from "../src/prisma/prisma.service";
import { setupApp } from "../src/common/setup-app";

jest.mock("node:child_process", () => ({
  ...jest.requireActual<typeof import("node:child_process")>(
    "node:child_process",
  ),
  execFile: jest.fn(),
}));
const execute = execFile as unknown as jest.Mock;
const address = "0x" + "ab".repeat(20);

describe("home HTTP requests through real baw process boundary (isolated CLI/RPC)", () => {
  let app: INestApplication;
  let now = Date.now();
  let connected = true;
  const native = jest.fn(async () => ({
    kind: "NATIVE",
    symbol: "BNB",
    balance: "1.0",
    valueUsd: null,
  }));
  const read = jest.fn(async (_chain, _method, params) => {
    const call = params[0];
    expect(Object.values(proxies)).toContain(call.to);
    return feedResult(
      call.data,
      call.to === proxies.bsc ? 60000000000n : 15000000000n,
    );
  });
  const count = (command: string) =>
    execute.mock.calls.filter((c) => c[1][1] === command).length;

  beforeAll(async () => {
    execute.mockImplementation((_path, args: string[], _options, callback) => {
      const command = args[1];
      let data;
      if (command === "status")
        data = { status: connected ? "CONNECTED" : "UNCONNECTED" };
      else if (command === "address")
        data = {
          addresses: [{ binanceChainId: "56", chainName: "BSC", address }],
          sessionToken: "fixture-secret",
        };
      else if (command === "signout") {
        connected = false;
        data = { status: "LOGGED_OUT" };
      } else
        throw new Error("State-changing CLI commands forbidden in fixture");
      setImmediate(() =>
        callback(null, JSON.stringify({ success: true, data })),
      );
    });
    const module = await Test.createTestingModule({ imports: [WalletModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(MarketRpcProvider)
      .useValue({ read, bscBlock: jest.fn().mockResolvedValue("0x123") })
      .overrideProvider(ConnectedHoldingsProvider)
      .useValue({ native, bscBlock: jest.fn().mockResolvedValue("0x123") })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
  });
  beforeEach(() => {
    jest.spyOn(Date, "now").mockImplementation(() => now);
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await app.close();
  });
  const api = () => request(app.getHttpServer());

  it("runs one status and one address for simultaneous cold status+holdings+identity, then reuses the 2s snapshot", async () => {
    const paths = ["status", "holdings?chain=bsc", "identity?chain=bsc"];
    for (let round = 0; round < 2; round++) {
      const results = await Promise.all(
        paths.map((path) =>
          api()
            .get("/api/v1/wallet/" + path)
            .expect(200),
        ),
      );
      expect(results[0].body.data.status).toBe("CONNECTED");
      expect(results[1].body.data).toMatchObject({
        coverage: "NATIVE_ONLY",
        addressSource: "WALLET_STATUS_ADDRESSES",
        bnbPriceUsd: "600.0",
        solPriceUsd: "150.0",
        assets: [{ valueUsd: "600.0" }],
      });
      expect(results[1].body.data.address).toBe(results[2].body.data.address);
      expect(JSON.stringify(results.map((r) => r.body))).not.toContain(
        "fixture-secret",
      );
      expect(count("status")).toBe(1);
      expect(count("address")).toBe(1);
      expect(native).toHaveBeenCalledTimes(1);
      expect(read).toHaveBeenCalledTimes(4);
      for (const proxy of Object.values(proxies)) {
        expect(
          read.mock.calls
            .filter(([, , params]) => params[0].to === proxy)
            .map(
              ([, , params]) =>
                feedAbi.parseTransaction({ data: params[0].data })!.name,
            )
            .sort(),
        ).toEqual(["decimals", "latestRoundData"]);
      }
    }
    now += 2000;
    await api().get("/api/v1/wallet/holdings?chain=bsc").expect(200);
    expect(count("status")).toBe(2);
    expect(count("address")).toBe(2);
    expect(native).toHaveBeenCalledTimes(1);
  });

  it("signout immediately prevents cached identity/holdings from returning any wallet", async () => {
    await api().post("/api/v1/wallet/signout").send({}).expect(201);
    for (const endpoint of ["identity", "holdings"]) {
      const result = await api()
        .get("/api/v1/wallet/" + endpoint)
        .expect(409);
      expect(result.body).toMatchObject({
        code: "WALLET_NOT_CONNECTED",
        data: null,
      });
    }
    expect(count("address")).toBe(2);
  });
});
