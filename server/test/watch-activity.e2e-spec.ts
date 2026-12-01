import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { setupApp } from "../src/common/setup-app";
import { PrismaService } from "../src/prisma/prisma.service";
import { WatchModule } from "../src/modules/watch/watch.module";
import { WatchActivityRepository } from "../src/modules/watch/watch-activity.repository";
import { WatchDayRepository } from "../src/modules/watch/watch-day.repository";
import { WatchRpcProvider } from "../src/modules/watch/watch-rpc.provider";
const id = randomUUID(),
  time = new Date("2026-11-27T00:00:00Z");
const wallet = {
  id,
  chain: "solana",
  address: "public-address",
  label: "public-label",
};
const job = {
  lastAttemptAt: time,
  lastSuccessAt: time,
  nextRunAt: time,
  errorCode: null,
  cursor: {},
};
const event = (index: number) => ({
  id: `${index.toString().padStart(8, "0")}-0000-4000-8000-000000000000`,
  walletId: id,
  chain: "solana",
  txHash: "signature",
  logIndex: `token:${index}`,
  blockTime: time,
  direction: "TRANSFER",
  tokenAddress: "mint",
  tokenSymbol: null,
  tokenName: null,
  imageUrl: null,
  amountRaw: "100",
  amountUi: "1.00",
  valueUsd: null,
  counterparty: null,
  source: "SOLANA_RPC_TOKEN_BALANCE_DELTA",
  fetchedAt: time,
  wallet,
});
describe("watch P1 HTTP contract", () => {
  let app: INestApplication;
  const repository = {
    wallets: jest.fn(),
    wallet: jest.fn(),
    events: jest.fn(),
  };
  const dayJobs = {
    ensure: jest.fn(),
  };
  const rpc = { configuration: jest.fn() };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [WatchModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(WatchActivityRepository)
      .useValue(repository)
      .overrideProvider(WatchDayRepository)
      .useValue(dayJobs)
      .overrideProvider(WatchRpcProvider)
      .useValue(rpc)
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    jest.resetAllMocks();
    rpc.configuration.mockReturnValue(null);
    repository.wallets.mockResolvedValue([{ ...wallet, collectionJob: job }]);
    repository.wallet.mockResolvedValue(wallet);
    repository.events.mockResolvedValue([]);
    dayJobs.ensure.mockResolvedValue([]);
  });
  const get = (path: string) =>
    request(app.getHttpServer()).get("/api/v1/watch/" + path);
  it("separates no-wallets, not-started, collected-empty and upstream failure", async () => {
    expect((await get("activity?chain=solana")).body.data).toMatchObject({
      state: "EMPTY",
      items: [],
      fetchedAt: time.toISOString(),
    });
    repository.wallets.mockResolvedValueOnce([]);
    expect((await get("activity?chain=solana")).body.data.state).toBe(
      "NO_WALLETS",
    );
    repository.wallets.mockResolvedValueOnce([
      { ...wallet, collectionJob: null },
    ]);
    expect((await get("activity?chain=solana")).body.data).toMatchObject({
      state: "COLLECTING",
      fetchedAt: null,
    });
    rpc.configuration.mockReturnValueOnce("WATCH_RPC_UNSET");
    const unset = await get("activity?chain=solana");
    expect(unset.status).toBe(409);
    expect(unset.body).toMatchObject({ code: "WATCH_RPC_UNSET", data: null });
    repository.wallets.mockResolvedValueOnce([
      { ...wallet, collectionJob: { ...job, errorCode: "WATCH_RPC_ERROR" } },
    ]);
    const failed = await get("activity?chain=solana");
    expect(failed.status).toBe(502);
    expect(failed.body).toMatchObject({ code: "WATCH_RPC_ERROR", data: null });

    // Rate-limited wallet with cached rows preserves history and exposes warningCode.
    repository.wallets.mockResolvedValueOnce([
      {
        ...wallet,
        collectionJob: { ...job, errorCode: "WATCH_RPC_RATE_LIMITED" },
      },
    ]);
    repository.events.mockResolvedValueOnce([event(1)]);
    const cachedOn429 = await get("activity?chain=solana");
    expect(cachedOn429.status).toBe(200);
    expect(cachedOn429.body.data).toMatchObject({
      state: "READY",
      warningCode: "WATCH_RPC_RATE_LIMITED",
    });
    expect(cachedOn429.body.data.items).toHaveLength(1);

    // Rate-limited wallet with zero cached rows still returns 502 (never masks empty failure).
    repository.wallets.mockResolvedValueOnce([
      {
        ...wallet,
        collectionJob: { ...job, errorCode: "WATCH_RPC_RATE_LIMITED" },
      },
    ]);
    repository.events.mockResolvedValueOnce([]);
    const emptyOn429 = await get("activity?chain=solana");
    expect(emptyOn429.status).toBe(502);
    expect(emptyOn429.body).toMatchObject({
      code: "WATCH_RPC_RATE_LIMITED",
      data: null,
    });
  });
  it("serves signed amounts and source, cleans images and paginates by time+id with scoped cursors", async () => {
    repository.events.mockResolvedValueOnce(
      Array.from({ length: 21 }, (_, i) => event(21 - i)),
    );
    const first = await get("activity?chain=solana");
    expect(first.body.data).toMatchObject({
      state: "READY",
      limit: 20,
      source: "CHAIN_RPC",
    });
    expect(first.body.data.items).toHaveLength(20);
    expect(first.body.data.items[0]).toMatchObject({
      source: "SOLANA_RPC_TOKEN_BALANCE_DELTA",
      fetchedAt: time.toISOString(),
      wallet,
    });
    const cursor = first.body.data.nextCursor;
    expect(typeof cursor).toBe("string");
    await get(`activity?chain=solana&cursor=${cursor}`);
    expect(repository.events).toHaveBeenLastCalledWith({
      chain: "solana",
      OR: [
        { blockTime: { lt: time } },
        { blockTime: time, id: { lt: event(2).id } },
      ],
    });
    expect(
      (await get(`activity?chain=solana&direction=BUY&cursor=${cursor}`))
        .status,
    ).toBe(400);
    expect((await get(`wallets/${id}/activity?cursor=${cursor}`)).status).toBe(
      400,
    );
    for (const image of [
      "https://gmgn.ai/a.png",
      "https://cdn.gmgn.ai/a.png",
      "https://gmgn.ai./a.png",
      "data:image/svg+xml,x",
      "https://u:secret@cdn.example/a",
    ]) {
      repository.events.mockResolvedValueOnce([
        { ...event(1), imageUrl: image },
      ]);
      expect(
        (await get("activity?chain=solana")).body.data.items[0].imageUrl,
      ).toBeNull();
    }
  });
  it("supports BUY/SELL filters and isolates single-wallet queries", async () => {
    const counterLegGuard = {
      NOT: {
        tokenAddress: "native",
        tradeId: { not: null },
        quoteTokenAddress: { not: null },
      },
    };
    for (const direction of ["BUY", "SELL"]) {
      const response = await get(
        `wallets/${id}/activity?direction=${direction}`,
      );
      expect(response.status).toBe(200);
      expect(repository.events).toHaveBeenLastCalledWith({
        chain: "solana",
        walletId: id,
        direction,
        ...counterLegGuard,
      });
    }
    repository.wallet.mockResolvedValueOnce(null);
    expect((await get(`wallets/${randomUUID()}/activity`)).body.code).toBe(
      "WATCH_WALLET_NOT_FOUND",
    );
    const tradeRes = await get(`wallets/${id}/activity?direction=TRADE`);
    expect(tradeRes.status).toBe(200);
    expect(tradeRes.body.data).toMatchObject({
      direction: "TRADE",
      coverage: "SOLANA_LATEST_10_THEN_INCREMENTAL",
    });
    expect(dayJobs.ensure).not.toHaveBeenCalled();
    expect(repository.events).toHaveBeenLastCalledWith({
      chain: "solana",
      walletId: id,
      direction: { in: ["BUY", "SELL"] },
      ...counterLegGuard,
    });
  });
  it("supports Asia/Shanghai date window, direction=TRADE, honest day coverage, and date-bound cursors", async () => {
    const from = new Date("2026-11-26T16:00:00.000Z");
    const to = new Date("2026-11-27T16:00:00.000Z");
    const dayJobBase = {
      walletId: id,
      date: "2026-11-27",
      fromTime: from,
      toTime: to,
      cursor: { before: "sig-20" },
      complete: false,
      coveredThrough: new Date("2026-11-27T15:00:00.000Z"),
      lastAttemptAt: time,
      lastSuccessAt: time,
      nextRunAt: time,
      errorCode: null,
    };
    dayJobs.ensure.mockResolvedValueOnce([dayJobBase]);
    const collecting = await get(
      `wallets/${id}/activity?date=2026-11-27&direction=TRADE`,
    );
    expect(collecting.status).toBe(200);
    expect(dayJobs.ensure).toHaveBeenCalledWith([id], "2026-11-27", from, to);
    expect(collecting.body.data).toMatchObject({
      state: "COLLECTING",
      date: "2026-11-27",
      direction: "TRADE",
      coverage: "SOLANA_DAY_ADDRESS_SIGNATURES",
      dayWindow: {
        date: "2026-11-27",
        timeZone: "Asia/Shanghai",
        fromTime: from.toISOString(),
        toTime: to.toISOString(),
        complete: false,
      },
    });
    expect(repository.events).toHaveBeenLastCalledWith({
      chain: "solana",
      walletId: id,
      direction: { in: ["BUY", "SELL"] },
      NOT: {
        tokenAddress: "native",
        tradeId: { not: null },
        quoteTokenAddress: { not: null },
      },
      blockTime: { gte: from, lt: to },
    });

    dayJobs.ensure.mockResolvedValueOnce([
      {
        ...dayJobBase,
        cursor: { head: "sig-0" },
        complete: true,
        nextRunAt: new Date("9999-01-01T00:00:00Z"),
      },
    ]);
    const empty = await get("activity?chain=solana&date=2026-11-27&direction=TRADE");
    expect(empty.body.data).toMatchObject({
      state: "EMPTY",
      dayWindow: { complete: true },
      collection: [{ walletId: id, complete: true, catchingUp: false, nextRunAt: null }],
    });

    dayJobs.ensure.mockResolvedValue([
      { ...dayJobBase, cursor: { head: "sig-0" }, complete: true },
    ]);
    repository.events.mockResolvedValueOnce(
      Array.from({ length: 21 }, (_, i) => ({ ...event(21 - i), direction: "BUY" })),
    );
    const ready = await get(
      `wallets/${id}/activity?date=2026-11-27&direction=TRADE`,
    );
    expect(ready.body.data.state).toBe("READY");
    const dayCursor = ready.body.data.nextCursor as string;
    expect(typeof dayCursor).toBe("string");
    expect(
      (
        await get(
          `wallets/${id}/activity?date=2026-11-27&direction=TRADE&cursor=${dayCursor}`,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await get(
          `wallets/${id}/activity?date=2026-11-26&direction=TRADE&cursor=${dayCursor}`,
        )
      ).status,
    ).toBe(400);
    expect(
      (await get(`wallets/${id}/activity?direction=TRADE&cursor=${dayCursor}`))
        .status,
    ).toBe(400);

    dayJobs.ensure.mockResolvedValueOnce([
      { ...dayJobBase, errorCode: "WATCH_RPC_DATA_UNAVAILABLE" },
    ]);
    const failed = await get(
      `wallets/${id}/activity?date=2026-11-27&direction=TRADE`,
    );
    expect(failed.status).toBe(502);
    expect(failed.body.code).toBe("WATCH_RPC_DATA_UNAVAILABLE");
  });
  it.each([
    "activity",
    "activity?chain=base",
    "activity?chain=solana&direction=TRANSFER",
    "activity?chain=solana&cursor=bad",
    "activity?chain=solana&extra=1",
    "activity?chain=solana&date=2026-02-30",
    "activity?chain=solana&date=bad",
    "activity?chain=solana&date=",
    "activity?chain=solana&date=1969-12-31",
    "wallets/bad/activity",
  ])("validates %s", async (path) => {
    expect((await get(path)).body.code).toBe("VALIDATION_ERROR");
  });
});
