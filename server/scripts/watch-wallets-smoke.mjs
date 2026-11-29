import "reflect-metadata";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { Test } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
const require = createRequire(import.meta.url);
const {
  WatchCollectorService,
} = require("../dist/modules/watch/watch-collector.service.js");
const { WatchModule } = require("../dist/modules/watch/watch.module.js");
const { PrismaService } = require("../dist/prisma/prisma.service.js");
const { setupApp } = require("../dist/common/setup-app.js");
const database = new URL(process.env.DATABASE_URL);
assert.ok(
  ["localhost", "127.0.0.1"].includes(database.hostname),
  "Smoke requires local PostgreSQL",
);
// Synthetic addresses stay in a disposable schema, never the real watch list.
const schema = "watch_smoke_" + randomUUID().replaceAll("-", "");
const admin = new PrismaClient();
database.searchParams.set("schema", schema);
database.searchParams.set("connection_limit", "4");
let app;
let db;
async function start() {
  db = new PrismaService({ datasourceUrl: database.href });
  const module = await Test.createTestingModule({ imports: [WatchModule] })
    .overrideProvider(WatchCollectorService)
    .useValue({})
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  app = module.createNestApplication({ logger: false });
  setupApp(app);
  await app.init();
}
const base = "/api/v1/watch/wallets";
const call = () => request(app.getHttpServer());
const evm = (index) => "0x" + index.toString(16).padStart(40, "0");
try {
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await start();
  const sql = await readFile(
    new URL(
      "../prisma/migrations/20261127000000_watched_wallets/migration.sql",
      import.meta.url,
    ),
    "utf8",
  );
  for (const statement of sql.split(";").filter((part) => part.trim()))
    await db.$executeRawUnsafe(statement);
  const added = await call()
    .post(base)
    .send({ chain: "bsc", address: evm(1000), label: "isolated smoke" });
  assert.equal(added.status, 201);
  const id = added.body.data.id;
  assert.equal(
    (
      await call()
        .patch(`${base}/${id}`)
        .send({ label: "persisted", note: "test" })
    ).status,
    200,
  );
  await app.close();
  await start();
  const list = await call().get(base + "?chain=bsc");
  assert.equal(list.body.data.items[0].label, "persisted");
  assert.equal(list.body.data.items[0].id, id);
  assert.equal((await call().delete(`${base}/${id}`)).status, 200);
  assert.equal(
    (await call().delete(`${base}/${id}`)).body.code,
    "WATCH_WALLET_NOT_FOUND",
  );
  console.log(
    "PASS: actual PostgreSQL CRUD and persistence across app/connection restart",
  );
  const duplicates = await Promise.all(
    Array.from({ length: 4 }, () =>
      call()
        .post(base)
        .send({ chain: "bsc", address: evm(1001) }),
    ),
  );
  assert.equal(duplicates.filter((r) => r.status === 201).length, 1);
  assert.equal(
    duplicates.filter((r) => r.body.code === "WATCH_WALLET_EXISTS").length,
    3,
  );
  await db.watchedWallet.deleteMany();
  await db.watchedWallet.createMany({
    data: Array.from({ length: 99 }, (_, i) => ({
      chain: "bsc",
      address: evm(i),
      addressNormalized: evm(i),
    })),
  });
  const raced = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      call()
        .post(base)
        .send({ chain: "bsc", address: evm(2000 + i) }),
    ),
  );
  assert.equal(raced.filter((r) => r.status === 201).length, 1);
  assert.equal(
    raced.filter((r) => r.body.code === "WATCH_WALLET_LIMIT").length,
    7,
  );
  assert.equal(await db.watchedWallet.count({ where: { chain: "bsc" } }), 100);
  assert.equal(
    (
      await call()
        .post(base)
        .send({ chain: "solana", address: "1".repeat(32) })
    ).status,
    201,
  );
  console.log(
    "PASS: concurrent duplicates, 99 + 8 insert race capped at 100, chain isolation",
  );
  const indexes =
    await db.$queryRaw`SELECT indexname FROM pg_indexes WHERE schemaname = ${schema} AND tablename = 'WatchedWallet'`;
  assert.equal(indexes.length, 3);
  console.log(
    "PASS: migrated primary key, uniqueness and chain/createdAt index",
  );
} finally {
  if (app) await app.close();
  else if (db) await db.$disconnect();
  await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await admin.$disconnect();
  console.log("CLEANUP: removed disposable watch smoke schema");
}
