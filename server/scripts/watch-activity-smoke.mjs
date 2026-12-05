import "reflect-metadata";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { PrismaClient } from "@prisma/client";
const require = createRequire(import.meta.url);
const {
  WatchCollectionRepository,
} = require("../dist/modules/watch/watch-collection.repository");
const {
  WatchActivityRepository,
} = require("../dist/modules/watch/watch-activity.repository");
const {
  WatchActivityService,
} = require("../dist/modules/watch/watch-activity.service");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
const schema = "watch_activity_smoke_" + randomUUID().replaceAll("-", "");
const admin = new PrismaClient();
url.searchParams.set("schema", schema);
url.searchParams.set("connection_limit", "4");
let db = new PrismaClient({ datasourceUrl: url.href });
const counts = {};
const verifiedSource = process.argv.includes("--bonding")
  ? "SOLANA_RPC_PUMPFUN_BONDING_SWAP"
  : "SOLANA_RPC_PUMPSWAP_SWAP";
try {
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  for (const migration of [
    "20261127000000_watched_wallets",
    "20261127010000_watched_wallet_events",
    "20261127020000_watch_trade_details",
  ]) {
    const sql = await readFile(
      new URL(
        `../prisma/migrations/${migration}/migration.sql`,
        import.meta.url,
      ),
      "utf8",
    );
    for (const statement of sql.split(";").filter((s) => s.trim()))
      await db.$executeRawUnsafe(statement);
  }
  const wallets = await Promise.all(
    [1, 2].map((n) =>
      db.watchedWallet.create({
        data: {
          chain: "solana",
          address: "isolated-" + n,
          addressNormalized: "isolated-" + n,
        },
      }),
    ),
  );
  let jobs = new WatchCollectionRepository(db);
  const claims = await Promise.all([jobs.claim(), jobs.claim(), jobs.claim()]);
  assert.equal(claims.filter(Boolean).length, 1);
  counts.globalConcurrentClaims = 1;
  const first = claims.find(Boolean);
  const baseEvent = {
    txHash: "isolated-shared-transaction",
    logIndex: "token:isolated",
    blockTime: new Date("2026-11-27T00:00:00Z"),
    direction: "TRANSFER",
    tokenAddress: "isolated",
    amountRaw: "12345678901234567890",
    amountUi: "12345678901.234567890",
    source: "ISOLATED_FIXTURE",
  };
  const result = {
    events: [baseEvent, baseEvent],
    cursor: { head: "checkpoint" },
    catchUp: false,
  };
  assert.equal(
    await jobs.complete(first.walletId, randomUUID(), "solana", result),
    false,
  );
  assert.equal(await db.watchedWalletEvent.count(), 0);
  assert.equal(
    await jobs.complete(first.walletId, first.leaseToken, "solana", result),
    true,
  );
  assert.equal(await db.watchedWalletEvent.count(), 1);
  // A same-key replay with stronger decoder evidence upgrades in place. Identity,
  // quantities and pagination timestamps survive, and weaker/conflicting replays cannot flip it.
  const original = await db.watchedWalletEvent.findFirstOrThrow({
    where: { walletId: first.walletId },
  });
  async function replay(event) {
    await db.watchCollectionJob.update({
      where: { walletId: first.walletId },
      data: { nextRunAt: new Date(0) },
    });
    // Keep the second wallet from winning this isolated claim.
    await db.watchCollectionJob.updateMany({
      where: { walletId: { not: first.walletId } },
      data: { nextRunAt: new Date(Date.now() + 60000) },
    });
    const lease = await jobs.claim();
    assert.equal(lease.walletId, first.walletId);
    await jobs.complete(lease.walletId, lease.leaseToken, "solana", {
      ...result,
      events: [event],
    });
  }
  const verified = {
    ...baseEvent,
    direction: "BUY",
    source: verifiedSource,
  };
  await replay({ ...verified, amountRaw: "different" });
  assert.equal(
    (
      await db.watchedWalletEvent.findUniqueOrThrow({
        where: { id: original.id },
      })
    ).direction,
    "TRANSFER",
  );
  await replay(verified);
  await replay(baseEvent);
  await replay({ ...verified, direction: "SELL" });
  const upgraded = await db.watchedWalletEvent.findUniqueOrThrow({
    where: { id: original.id },
  });
  assert.equal(upgraded.direction, "BUY");
  assert.equal(upgraded.source, verifiedSource);
  for (const field of ["id", "amountRaw", "amountUi", "blockTime", "fetchedAt"])
    assert.deepEqual(upgraded[field], original[field]);
  assert.equal(await db.watchedWalletEvent.count(), 1);
  counts.monotonicSameKeyReclassification = true;
  counts.verifiedSource = verifiedSource;
  await db.watchCollectionJob.updateMany({
    where: { walletId: { not: first.walletId } },
    data: { nextRunAt: new Date(0) },
  });
  const second = await jobs.claim();
  assert.ok(second && second.walletId !== first.walletId);
  await jobs.complete(second.walletId, second.leaseToken, "solana", result);
  assert.equal(await db.watchedWalletEvent.count(), 2);
  counts.sameTransactionWalletPartitions = 2;
  await db.watchCollectionJob.update({
    where: { walletId: first.walletId },
    data: { nextRunAt: new Date(0) },
  });
  const retry = await jobs.claim();
  assert.equal(retry.walletId, first.walletId);
  // Force a real constraint failure after the checkpoint update: both must roll back.
  await assert.rejects(
    jobs.complete(retry.walletId, retry.leaseToken, "solana", {
      ...result,
      cursor: { head: "must-not-commit" },
      events: [{ ...baseEvent, logIndex: "bad", direction: "INVALID" }],
    }),
  );
  const rolledBack = await db.watchCollectionJob.findUnique({
    where: { walletId: retry.walletId },
  });
  assert.deepEqual(rolledBack.cursor, { head: "checkpoint" });
  assert.equal(rolledBack.leaseToken, retry.leaseToken);
  await jobs.fail(
    retry.walletId,
    retry.leaseToken,
    retry.attempts,
    "WATCH_RPC_RATE_LIMITED",
  );
  const failed = await db.watchCollectionJob.findUnique({
    where: { walletId: retry.walletId },
  });
  assert.deepEqual(failed.cursor, { head: "checkpoint" });
  assert.equal(failed.errorCode, "WATCH_RPC_RATE_LIMITED");
  assert.ok(failed.nextRunAt.getTime() > Date.now());
  counts.atomicRollbackAndBackoff = true;
  // Recover an abandoned lease after its expiry and reject the old worker.
  await db.watchCollectionJob.update({
    where: { walletId: first.walletId },
    data: {
      leaseToken: retry.leaseToken,
      lockedUntil: new Date(0),
      nextRunAt: new Date(0),
    },
  });
  const recovered = await jobs.claim();
  assert.ok(recovered && recovered.leaseToken !== retry.leaseToken);
  assert.equal(
    await jobs.complete(first.walletId, retry.leaseToken, "solana", result),
    false,
  );
  await jobs.complete(
    recovered.walletId,
    recovered.leaseToken,
    "solana",
    result,
  );
  await db.$disconnect();
  db = new PrismaClient({ datasourceUrl: url.href });
  jobs = new WatchCollectionRepository(db);
  assert.equal(await db.watchedWalletEvent.count(), 2);
  assert.deepEqual(
    (
      await db.watchCollectionJob.findUnique({
        where: { walletId: first.walletId },
      })
    ).cursor,
    { head: "checkpoint" },
  );
  counts.restartAndLeaseFencing = true;
  // Real database pagination, including ties and concurrent inserts.
  await db.watchedWalletEvent.createMany({
    data: Array.from({ length: 25 }, (_, n) => ({
      ...baseEvent,
      walletId: first.walletId,
      chain: "solana",
      logIndex: `pagination:${n}`,
      fetchedAt: new Date(),
    })),
  });
  const service = new WatchActivityService(new WatchActivityRepository(db), {
    configuration: () => null,
  });
  const page1 = await service.list(
    "solana",
    { direction: "ALL" },
    first.walletId,
  );
  assert.equal(page1.items.length, 20);
  assert.ok(page1.nextCursor);
  await db.watchedWalletEvent.create({
    data: {
      ...baseEvent,
      walletId: first.walletId,
      chain: "solana",
      logIndex: "newer",
      blockTime: new Date(),
      fetchedAt: new Date(),
    },
  });
  const page2 = await service.list(
    "solana",
    { direction: "ALL", cursor: page1.nextCursor },
    first.walletId,
  );
  assert.equal(page2.items.length, 6);
  assert.equal(page2.nextCursor, null);
  assert.equal(
    new Set([...page1.items, ...page2.items].map((e) => e.id)).size,
    26,
  );
  counts.stablePaginationItems = 26;
  await db.watchedWallet.delete({ where: { id: first.walletId } });
  assert.equal(
    await db.watchedWalletEvent.count({ where: { walletId: first.walletId } }),
    0,
  );
  assert.equal(
    await db.watchCollectionJob.count({ where: { walletId: first.walletId } }),
    0,
  );
  assert.equal(await db.watchedWallet.count(), wallets.length - 1);
  assert.equal(await db.watchedWalletEvent.count(), 1);
  counts.cascadeAndOtherWalletIsolation = true;
  console.log(
    JSON.stringify({ status: "PASS", isolatedPostgres: true, counts }),
  );
} finally {
  await db.$disconnect();
  await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await admin.$disconnect();
  console.log("CLEANUP: disposable schema removed; real watch list untouched");
}
