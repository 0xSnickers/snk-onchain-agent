import { AppError } from "../src/common/http";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { WatchedWallet } from "@prisma/client";
import request from "supertest";
import { setupApp } from "../src/common/setup-app";
import { PrismaService } from "../src/prisma/prisma.service";
import { WatchActivityService } from "../src/modules/watch/watch-activity.service";
import { WatchModule } from "../src/modules/watch/watch.module";

// Isolated repository fixture: exercise the real repository + service + HTTP validation.
describe("watch wallet P0 API", () => {
  let app: INestApplication;
  const rows = new Map<string, WatchedWallet>();
  const delegate = {
    findMany: jest.fn(async ({ where }: { where: { chain: string } }) =>
      [...rows.values()].filter((r) => r.chain === where.chain).reverse(),
    ),
    findUnique: jest.fn(
      async ({
        where,
      }: {
        where: {
          chain_addressNormalized: { chain: string; addressNormalized: string };
        };
      }) =>
        [...rows.values()].find(
          (r) =>
            r.chain === where.chain_addressNormalized.chain &&
            r.addressNormalized ===
              where.chain_addressNormalized.addressNormalized,
        ) ?? null,
    ),
    count: jest.fn(
      async ({ where }: { where: { chain: string } }) =>
        [...rows.values()].filter((r) => r.chain === where.chain).length,
    ),
    create: jest.fn(
      async ({
        data,
      }: {
        data: Omit<WatchedWallet, "id" | "createdAt" | "updatedAt">;
      }) => {
        const row = {
          ...data,
          id: randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        rows.set(row.id, row);
        return row;
      },
    ),
    update: jest.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<WatchedWallet>;
      }) => {
        const row = rows.get(where.id);
        if (!row) throw missing();
        const updated = { ...row, ...data, updatedAt: new Date() };
        rows.set(row.id, updated);
        return updated;
      },
    ),
    delete: jest.fn(async ({ where }: { where: { id: string } }) => {
      if (!rows.delete(where.id)) throw missing();
    }),
  };
  const db = {
    watchedWallet: delegate,
    $queryRaw: jest.fn().mockResolvedValue([{ "?column?": 1 }]),
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [WatchModule] })
      .overrideProvider(WatchActivityService)
      .useValue({
        list: () => ({ state: "COLLECTING" }),
        wallet: () => {
          throw new AppError(
            "WATCH_WALLET_NOT_FOUND",
            "Watched wallet was not found",
            404,
          );
        },
      })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    rows.clear();
    jest.clearAllMocks();
  });
  const call = () => request(app.getHttpServer());
  const base = "/api/v1/watch/wallets";
  const evm = "0x52908400098527886e0f7030069857d2e4169ee7";
  it("returns honest empty lists, creates checksum addresses, updates only metadata and deletes", async () => {
    expect((await call().get(base + "?chain=bsc")).body.data).toEqual({
      chain: "bsc",
      items: [],
      limit: 100,
    });
    const added = await call().post(base).send({
      chain: "bsc",
      address: evm,
      label: " Test ",
      note: "<script>text</script>",
    });
    expect(added.status).toBe(201);
    expect(added.body.data).toMatchObject({
      address: "0x52908400098527886E0F7030069857D2E4169EE7",
      addressNormalized: evm,
      label: "Test",
      note: "<script>text</script>",
    });
    expect(added.body.data.createdAt).toEqual(expect.any(String));
    const id = added.body.data.id;
    expect((await call().get(base + "?chain=solana")).body.data.items).toEqual(
      [],
    );
    expect(
      (await call().get(base + "?chain=bsc")).body.data.items,
    ).toHaveLength(1);
    expect(
      (await call().patch(`${base}/${id}`).send({ label: null, note: "" })).body
        .data,
    ).toMatchObject({ label: null, note: null, addressNormalized: evm });
    expect((await call().delete(`${base}/${id}`)).body.data).toEqual({
      id,
      deleted: true,
    });
    expect((await call().get(base + "?chain=bsc")).body.data.items).toEqual([]);
    expect(
      (await call().patch(`${base}/${id}`).send({ label: "x" })).status,
    ).toBe(404);
    expect((await call().delete(`${base}/${id}`)).body.code).toBe(
      "WATCH_WALLET_NOT_FOUND",
    );
    expect(db.$queryRaw).toHaveBeenCalled();
  });
  it("accepts 32-byte base58 public keys and deduplicates EVM by lowercase without overwriting", async () => {
    expect(
      (
        await call().post(base).send({
          chain: "solana",
          address: "So11111111111111111111111111111111111111112",
        })
      ).status,
    ).toBe(201);
    await call()
      .post(base)
      .send({ chain: "bsc", address: evm, label: "original" });
    const duplicate = await call()
      .post(base)
      .send({
        chain: "bsc",
        address: "0x" + evm.slice(2).toUpperCase(),
        label: "overwrite",
      });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe("WATCH_WALLET_EXISTS");
    expect(
      (await call().get(base + "?chain=bsc")).body.data.items[0].label,
    ).toBe("original");
  });
  it.each([
    { chain: "bsc", address: "So11111111111111111111111111111111111111112" },
    { chain: "solana", address: evm },
    { chain: "solana", address: "1".repeat(31) },
    { chain: "solana", address: "z".repeat(44) },
    { chain: "solana", address: "0".repeat(32) },
    { chain: "bsc", address: evm, label: "x".repeat(65) },
    { chain: "bsc", address: evm, note: "x".repeat(281) },
    { chain: "bsc", address: evm, label: 1 },
    { chain: "ethereum", address: evm },
    { chain: "base", address: evm },
    { chain: "bsc", address: evm, unexpected: true },
  ])("rejects invalid or unsupported input: %j", async (body) => {
    const response = await call().post(base).send(body);
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("VALIDATION_ERROR");
    expect(rows.size).toBe(0);
  });
  it("rejects unknown fields, immutable address/chain edits, bad IDs and exposes P1 routes", async () => {
    for (const query of ["", "?chain=base", "?chain=bsc&extra=1"])
      expect((await call().get(base + query)).status).toBe(400);
    for (const body of [{ address: evm }, { chain: "solana" }])
      expect(
        (await call().patch(`${base}/${randomUUID()}`).send(body)).status,
      ).toBe(400);
    expect((await call().delete(base + "/bad-id")).status).toBe(400);
    expect((await call().get("/api/v1/watch/activity?chain=bsc")).status).toBe(
      200,
    );
    expect((await call().get(`${base}/${randomUUID()}/activity`)).status).toBe(
      404,
    );
  });
  it("enforces the per-chain cap without hiding duplicates or blocking the other chain", async () => {
    for (let i = 0; i < 100; i++) {
      const response = await call()
        .post(base)
        .send({
          chain: "bsc",
          address: "0x" + i.toString(16).padStart(40, "0"),
        });
      expect(response.status).toBe(201);
    }
    const response = await call()
      .post(base)
      .send({ chain: "bsc", address: evm });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe("WATCH_WALLET_LIMIT");
    expect(
      (
        await call()
          .post(base)
          .send({ chain: "bsc", address: "0x" + "0".repeat(40) })
      ).body.code,
    ).toBe("WATCH_WALLET_EXISTS");
    expect(
      (
        await call()
          .post(base)
          .send({ chain: "solana", address: "1".repeat(32) })
      ).status,
    ).toBe(201);
  });
});
import { Prisma } from "@prisma/client";
function missing() {
  return new Prisma.PrismaClientKnownRequestError("not found", {
    code: "P2025",
    clientVersion: "6.12.0",
  });
}
