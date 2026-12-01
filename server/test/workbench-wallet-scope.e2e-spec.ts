import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { setupApp } from "../src/common/setup-app";
import { AppError } from "../src/common/http";
import { PrismaService } from "../src/prisma/prisma.service";
import { WalletIdentityService } from "../src/modules/wallet/wallet-identity.service";
import { WalletService } from "../src/modules/wallet/wallet.service";
import { ConnectedWalletService } from "../src/modules/wallet/connected-wallet.service";
import * as delegation from "../src/modules/wallet/wallet-delegation";
import { ActivityController } from "../src/modules/wallet-activity/activity.controller";
import { ActivityService } from "../src/modules/wallet-activity/activity.service";
import { ActivityRepository } from "../src/modules/wallet-activity/activity.repository";
import { AgentController } from "../src/modules/agent-runs/agent.controller";
import { AgentStore } from "../src/modules/agent-runs/agent.store";
import { AgentLeaseRepository } from "../src/modules/agent-runs/lease.repository";
import { DetectionService } from "../src/modules/delegation/detection.service";
import { ResearchService } from "../src/modules/research/research.service";

// Isolated fixtures only; no CLI, ledger file, RPC or live database access.
const address = "0x" + "ab".repeat(20);
const historical = "0x" + "cd".repeat(20);
const solana = "So11111111111111111111111111111111111111112";
const solScope = "SOLANA:" + solana;
const evmScope = "EVM:" + address;
const oldScope = "EVM:" + historical;
const id = "8277dd94-6876-4044-a962-e4ac9592a575";
const addresses = [
  { binanceChainId: "56", chainName: "BSC", address },
  { binanceChainId: "CT_501", chainName: "Solana", address: solana },
];
const historicalItem = { id, walletScope: oldScope, txHash: "fixture-hash" };
const db = {
  executorSession: { findFirst: jest.fn() },
  walletActivity: { findFirst: jest.fn(), findMany: jest.fn() },
  agentAction: { findMany: jest.fn() },
  agentRun: { findMany: jest.fn(), findUnique: jest.fn() },
  agentNotification: { findMany: jest.fn(), updateMany: jest.fn() },
};
const status = jest.fn();

describe("workbench connected and historical wallet scopes", () => {
  let app: INestApplication;
  let ledger: jest.SpyInstance;
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ActivityController, AgentController],
      providers: [
        WalletIdentityService,
        ConnectedWalletService,
        ActivityService,
        ActivityRepository,
        AgentStore,
        { provide: WalletService, useValue: { status } },
        { provide: PrismaService, useValue: db },
        { provide: AgentLeaseRepository, useValue: {} },
        { provide: DetectionService, useValue: {} },
        { provide: ResearchService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => {
    jest.resetAllMocks();
    status.mockResolvedValue({ status: "CONNECTED", addresses });
    db.executorSession.findFirst.mockImplementation(async ({ where }) =>
      where.walletScope === oldScope ? { id: "historical" } : null,
    );
    db.walletActivity.findFirst.mockResolvedValue(null);
    db.walletActivity.findMany.mockImplementation(async ({ where }) =>
      where.walletScope === oldScope ? [historicalItem] : [],
    );
    db.agentAction.findMany.mockResolvedValue([]);
    db.agentRun.findMany.mockResolvedValue([]);
    db.agentRun.findUnique.mockResolvedValue({
      id,
      walletScope: solScope,
      confirmations: [],
      actions: [],
      contextJson: { private: "hidden-context" },
    });
    db.agentNotification.findMany.mockResolvedValue([]);
    db.agentNotification.updateMany.mockResolvedValue({ count: 0 });
    ledger = jest
      .spyOn(delegation, "readLedgerIdentity")
      .mockImplementation(() => {
        throw new Error("Explicit scopes must never read the ledger");
      });
  });
  afterEach(() => jest.restoreAllMocks());
  const api = () => request(app.getHttpServer());
  const paths = ["wallet/activity", "agent/runs", "agent/notifications"];

  it.each([solScope, evmScope])(
    "accepts an unregistered connected chain identity (%#)",
    async (scope) => {
      for (const path of paths) {
        const result = await api()
          .get("/api/v1/" + path)
          .query({ walletScope: scope })
          .expect(200);
        if (path === "agent/notifications")
          expect(result.body.data).toEqual([]);
        else
          expect(result.body.data).toMatchObject({
            walletScope: scope,
            items: [],
            nextCursor: null,
          });
        if (path === "wallet/activity")
          expect(result.body.data.walletAddress).toBe(
            scope === solScope ? solana : address,
          );
      }
      expect(db.walletActivity.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { walletScope: scope } }),
      );
      expect(db.agentRun.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { walletScope: scope } }),
      );
      expect(db.agentNotification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { runId: { in: [] } } }),
      );
      expect(db.executorSession.findFirst).not.toHaveBeenCalled();
      expect(ledger).not.toHaveBeenCalled();
      const identity = await app.get(WalletIdentityService).current(scope);
      expect(identity).toMatchObject({
        scope,
        addressSource: "WALLET_STATUS_ADDRESSES",
        addresses,
      });
    },
  );

  it("reads individual runs and marks notifications only within the requested scope", async () => {
    const run = await api()
      .get(`/api/v1/agent/runs/${id}`)
      .query({ walletScope: solScope })
      .expect(200);
    expect(run.body.data.walletScope).toBe(solScope);
    expect(JSON.stringify(run.body)).not.toContain("hidden-context");
    await api()
      .get(`/api/v1/agent/runs/${id}`)
      .query({ walletScope: evmScope })
      .expect(404);
    db.agentRun.findMany.mockResolvedValue([{ id }]);
    await api()
      .post(`/api/v1/agent/notifications/${id}/read`)
      .query({ walletScope: solScope })
      .expect(201);
    expect(db.agentRun.findMany).toHaveBeenLastCalledWith({
      where: { walletScope: solScope },
      select: { id: true },
    });
    expect(db.agentNotification.updateMany).toHaveBeenLastCalledWith({
      where: { id, runId: { in: [id] } },
      data: { readAt: expect.any(Date) },
    });
    db.agentRun.findMany.mockResolvedValue([]);
    await api()
      .post(`/api/v1/agent/notifications/${id}/read`)
      .query({ walletScope: evmScope })
      .expect(201);
    expect(db.agentNotification.updateMany).toHaveBeenLastCalledWith({
      where: { id, runId: { in: [] } },
      data: { readAt: expect.any(Date) },
    });
    expect(ledger).not.toHaveBeenCalled();
  });

  it("keeps registered EVM sessions and imported activity partitions readable", async () => {
    for (const registeredBy of ["session", "activity"]) {
      if (registeredBy === "activity") {
        db.executorSession.findFirst.mockResolvedValue(null);
        db.walletActivity.findFirst.mockResolvedValue({ id });
      }
      const result = await api()
        .get("/api/v1/wallet/activity")
        .query({ walletScope: oldScope, type: "MINT" })
        .expect(200);
      expect(result.body.data).toMatchObject({
        walletScope: oldScope,
        walletAddress: historical,
        items: [{ id }],
      });
      expect(db.walletActivity.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { walletScope: oldScope, type: "MINT" },
        }),
      );
      await api()
        .get("/api/v1/agent/runs")
        .query({ walletScope: oldScope })
        .expect(200);
    }
    expect(ledger).not.toHaveBeenCalled();
  });

  it("preserves the omitted-scope ledger path even while connected to another wallet", async () => {
    ledger.mockReturnValue({
      scope: oldScope,
      address: historical,
      addresses: [],
    });
    for (const path of paths) {
      const result = await api()
        .get("/api/v1/" + path)
        .expect(200);
      if (path !== "agent/notifications")
        expect(result.body.data.walletScope).toBe(oldScope);
    }
    expect(status).not.toHaveBeenCalled();
    expect(db.executorSession.findFirst).not.toHaveBeenCalled();
  });

  it.each(["CONNECTED", "UNCONNECTED"])(
    "rejects unknown scopes without a ledger fallback (%s)",
    async (state) => {
      status.mockResolvedValue({ status: state, addresses });
      const unknown = "SOLANA:" + "2".repeat(32);
      for (const path of paths) {
        const result = await api()
          .get("/api/v1/" + path)
          .query({ walletScope: unknown })
          .expect(404);
        expect(result.body).toMatchObject({
          code: "WALLET_SCOPE_UNKNOWN",
          data: null,
        });
      }
      expect(ledger).not.toHaveBeenCalled();
    },
  );

  it("rejects the disconnected, unregistered formerly connected Solana identity", async () => {
    status.mockResolvedValue({ status: "UNCONNECTED" });
    await api()
      .get("/api/v1/wallet/activity")
      .query({ walletScope: solScope })
      .expect(404);
    expect(ledger).not.toHaveBeenCalled();
  });

  it("retains a registered partition on CLI failure and exposes failures for unknown scopes", async () => {
    status.mockRejectedValue(
      new AppError("WALLET_UNAVAILABLE", "Wallet status unavailable", 502),
    );
    await api()
      .get("/api/v1/wallet/activity")
      .query({ walletScope: oldScope })
      .expect(200);
    for (const path of paths) {
      const result = await api()
        .get("/api/v1/" + path)
        .query({ walletScope: solScope })
        .expect(502);
      expect(result.body).toMatchObject({
        code: "WALLET_UNAVAILABLE",
        data: null,
      });
    }
    expect(ledger).not.toHaveBeenCalled();
  });

  it("rejects malformed scopes at every query boundary before reading status or storage", async () => {
    const invalid = [
      "SOLANA:0invalid",
      "SOLANA:" + "2".repeat(31),
      "SOLANA:" + "2".repeat(45),
      "EVM:0x" + "0".repeat(40),
      "EVM:0x123",
      "solana:" + solana,
    ];
    for (const scope of invalid) {
      for (const path of [...paths, `agent/runs/${id}`]) {
        const result = await api()
          .get("/api/v1/" + path)
          .query({ walletScope: scope })
          .expect(400);
        expect(result.body.code).toBe("VALIDATION_ERROR");
      }
      const result = await api()
        .post(`/api/v1/agent/notifications/${id}/read`)
        .query({ walletScope: scope })
        .expect(400);
      expect(result.body.code).toBe("VALIDATION_ERROR");
    }
    expect(status).not.toHaveBeenCalled();
    expect(db.executorSession.findFirst).not.toHaveBeenCalled();
  });
});
