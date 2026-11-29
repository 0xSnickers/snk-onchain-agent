import "reflect-metadata";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
const require = createRequire(import.meta.url);
const { parseSolana } = require("../dist/modules/watch/watch-solana-parser");
const {
  upgradeWatchSwaps,
} = require("../dist/modules/watch/watch-swap-upgrade");
const {
  enrichWatchEvents,
} = require("../dist/modules/watch/watch-event-enrichment");
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
const schema = "watch_trades_" + randomUUID().replaceAll("-", "");
const admin = new PrismaClient();
url.searchParams.set("schema", schema);
const db = new PrismaClient({ datasourceUrl: url.href });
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
          address: `fixture-${n}`,
          addressNormalized: `fixture-${n}`,
        },
      }),
    ),
  );
  const { tx, signature } = JSON.parse(
    await readFile(
      new URL("../test/fixtures/watch-today-sell.json", import.meta.url),
      "utf8",
    ),
  );
  const events = parseSolana(
    tx,
    tx.transaction.message.accountKeys[0].pubkey,
    signature,
  );
  const base = events.find((e) => e.direction === "SELL"),
    credit = events.find((e) => e.direction === "BUY");
  assert.ok(base && credit);
  const fetchedAt = new Date("2026-11-27T10:00:00Z");
  for (const wallet of wallets)
    await db.watchedWalletEvent.create({
      data: {
        ...base,
        walletId: wallet.id,
        chain: "solana",
        direction: "TRANSFER",
        source: "SOLANA_RPC_TOKEN_BALANCE_DELTA",
        tradeId: null,
        tradeAmountUi: null,
        quoteAmountUi: null,
        quoteTokenAddress: null,
        quoteTokenSymbol: null,
        priceQuote: null,
        fetchedAt,
      },
    });
  const first = await db.watchedWalletEvent.findFirstOrThrow({
    where: { walletId: wallets[0].id },
  });
  await db.$transaction((client) =>
    enrichWatchEvents(client, wallets[0].id, "solana", [base]),
  );
  assert.equal(
    (await db.watchedWalletEvent.findUniqueOrThrow({ where: { id: first.id } }))
      .tradeId,
    null,
  );
  await db.$transaction(async (client) => {
    assert.equal(
      await upgradeWatchSwaps(client, wallets[0].id, "solana", [base]),
      1,
    );
    await enrichWatchEvents(client, wallets[0].id, "solana", [
      { ...base, amountRaw: "wrong" },
    ]);
  });
  assert.equal(
    (await db.watchedWalletEvent.findUniqueOrThrow({ where: { id: first.id } }))
      .tradeId,
    null,
  );
  for (let n = 0; n < 2; n++)
    await db.$transaction(async (client) => {
      await upgradeWatchSwaps(client, wallets[0].id, "solana", events);
      await client.watchedWalletEvent.createMany({
        data: [
          { ...credit, walletId: wallets[0].id, chain: "solana", fetchedAt },
        ],
        skipDuplicates: true,
      });
      await enrichWatchEvents(
        client,
        wallets[0].id,
        "solana",
        events.map((e) => ({
          ...e,
          tokenSymbol: "Fixture metadata",
          metadataSource: "ISOLATED_TEST",
          metadataFetchedAt: fetchedAt,
          metadataErrorCode: null,
        })),
      );
    });
  const changed = await db.watchedWalletEvent.findUniqueOrThrow({
    where: { id: first.id },
  });
  assert.equal(changed.direction, "SELL");
  assert.equal(changed.quoteAmountUi, "5.264753399");
  assert.equal(changed.tokenSymbol, "Fixture metadata");
  assert.equal(changed.amountRaw, first.amountRaw);
  assert.equal(changed.blockTime.toISOString(), first.blockTime.toISOString());
  assert.equal(changed.fetchedAt.toISOString(), first.fetchedAt.toISOString());
  const untouched = await db.watchedWalletEvent.findFirstOrThrow({
    where: { walletId: wallets[1].id },
  });
  assert.equal(untouched.direction, "TRANSFER");
  assert.equal(untouched.tradeId, null);
  assert.equal(untouched.tokenSymbol, null);
  assert.equal(
    await db.watchedWalletEvent.count({ where: { walletId: wallets[0].id } }),
    2,
  );
  console.log(
    JSON.stringify({
      migration: "PASS",
      walletIsolation: "PASS",
      identityAmountGuard: "PASS",
      strongerEvidenceGuard: "PASS",
      metadataBackfill: "PASS",
      replayIdempotence: "PASS",
      historicalAmountsAndTimesPreserved: "PASS",
    }),
  );
} catch {
  console.error("WATCH_TRADES_ISOLATED_SMOKE_FAILED");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
  await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await admin.$disconnect();
}
