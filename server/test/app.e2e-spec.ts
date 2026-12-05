import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { AgentLaunchService } from "../src/modules/market/agent-launch.service";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { BawService } from "../src/modules/wallet/baw.service";
import { MarketService } from "../src/modules/market/market.service";
import { setupApp } from "../src/common/setup-app";
describe("Local API contract", () => {
  let app: INestApplication;
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue([1]),
  };
  const baw = { run: jest.fn() };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AgentLaunchService)
      .useValue({
        list: jest.fn().mockResolvedValue({
          chain: "bsc",
          scope: "AGENT_LAUNCHPADS",
          coverage: "BOUNDED_SAMPLE",
          fetchedAt: "2026-10-28T00:00:00Z",
          tokens: [],
          sources: [],
        }),
      })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(BawService)
      .useValue(baw)
      .overrideProvider(MarketService)
      .useValue({
        search: jest
          .fn()
          .mockResolvedValue({ source: "DEX Screener", pairs: [] }),
      })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    baw.run.mockReset();
    baw.run.mockResolvedValue({ status: "UNCONNECTED" });
  });
  const call = () => request(app.getHttpServer());
  it("health includes a database check and envelope", async () => {
    const response = await call().get("/api/v1/health");
    expect(response.status).toBe(200);
    expect(response.body.data.database).toBe("connected");
    expect(response.body.code).toBe(0);
  });
  it("rejects cross-origin login and remote host", async () => {
    expect(
      (
        await call()
          .post("/api/v1/wallet/signin")
          .set("Origin", "https://evil.example")
      ).status,
    ).toBe(403);
    expect(
      (await call().get("/api/v1/health").set("Host", "evil.example")).status,
    ).toBe(403);
    const mobileH5 = await call()
      .get("/api/v1/health")
      .set("Origin", "http://127.0.0.1:8081");
    expect(mobileH5.status).toBe(200);
    expect(mobileH5.headers["access-control-allow-origin"]).toBe(
      "http://127.0.0.1:8081",
    );
    expect(baw.run).not.toHaveBeenCalled();
  });
  it("reports the real CLI status without exposing credentials", async () => {
    baw.run.mockResolvedValue({
      status: "UNCONNECTED",
      sessionToken: "secret",
    });
    const response = await call().get("/api/v1/wallet/status");
    expect(response.body.data).toEqual({ status: "UNCONNECTED", login: null });
    expect(baw.run).toHaveBeenCalledWith("status");
  });
  it("keeps legacy live balances delegated", async () => {
    const overview = await call().get("/api/v1/wallet/overview");
    expect(overview.status).toBe(409);
    expect(overview.body.code).toBe("WALLET_DELEGATED");
  });
  it("exposes Agent launch contract and rejects non-BNB or unexpected query inputs", async () => {
    const response = await call().get(
      "/api/v1/market/agent-launches?chain=bsc",
    );
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      chain: "bsc",
      scope: "AGENT_LAUNCHPADS",
      tokens: [],
      sources: [],
    });
    expect(
      (await call().get("/api/v1/market/agent-launches?chain=solana")).status,
    ).toBe(400);
    expect(
      (
        await call().get(
          "/api/v1/market/agent-launches?url=https://example.com",
        )
      ).status,
    ).toBe(400);
  });
  it("returns market and rejects invalid network", async () => {
    expect((await call().get("/api/v1/market/pairs")).body.data.pairs).toEqual(
      [],
    );
    expect((await call().get("/api/v1/market/pairs?chain=bad")).status).toBe(
      400,
    );
    expect((await call().get("/api/v1/market/pairs?q=")).status).toBe(400);
  });
  it("does not expose retired observation endpoints", async () => {
    for (const path of ["/api/v1/kols", "/api/v1/kols/reports"])
      expect((await call().get(path)).status).toBe(404);
    expect((await call().post("/api/v1/kols").send({})).status).toBe(404);
    expect(
      (await call().post("/api/v1/kols/sync-shared").send({})).status,
    ).toBe(404);
  });
});
