import { stats, safeCode } from "./watch-trades-live-summary.mjs";
import "reflect-metadata";
import "dotenv/config";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFile, stat, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
const require = createRequire(import.meta.url);
const { NetworkService } = require("../dist/common/network.service");
const {
  WatchRpcProvider,
} = require("../dist/modules/watch/watch-rpc.provider");
const {
  WatchTokenMetadataProvider,
} = require("../dist/modules/watch/watch-token-metadata.provider");
const { parseSolana } = require("../dist/modules/watch/watch-solana-parser");
const {
  upgradeWatchSwaps,
} = require("../dist/modules/watch/watch-swap-upgrade");
const {
  enrichWatchEvents,
} = require("../dist/modules/watch/watch-event-enrichment");
const walletId = "4b1ba225-2807-4410-a571-0aa33f253d18";
const address = "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6";
const signatures = [
  "21huGgZUZUghmX2uN6GNCfCZ9VQXoEfhRQNaoa1aukUFake6WzGnC2uyoWti28bR4jLpW6x5rdhbXGhvATNERQK9",
  "4BpW3adY6n7oYRiWSxepf27tpwVMffojjP53LLovAxdyzJ3k2PMjvutbjrGFKQK6ovQd2TZUfmRAdJU2QWCho5KH",
  "35bQBVtL5bujax1y8UVgoxadx7A2nEyH8Y3goZXjGnzzZ7WpFxgV1ki8m5AfDzeUQZzcsbxNAdGYYQUr6pM8QuqH",
];
const mint = "FeccRb35QDEEhru5c3HXznVmZDXcvVwJfNbRhSzqbWqX";
const otherMint = "C5xph2yL6gMdxmuLGxJBkGpmuDFfyi5fqkBNhvL6pump";
const network = new NetworkService(),
  rpc = new WatchRpcProvider(network),
  metadata = new WatchTokenMetadataProvider(network),
  db = new PrismaClient();
const report = {
  sampledAt: new Date().toISOString(),
  walletId,
  externalErrors: [],
  localErrors: [],
  transactionsRead: [],
  upgraded: 0,
  insertedProvenNativeCredits: 0,
};
async function apiActivity(merged = false) {
  const items = [],
    cursors = new Set();
  let cursor;
  do {
    const url = new URL(
      merged
        ? "http://127.0.0.1:9010/api/v1/watch/activity?chain=solana"
        : `http://127.0.0.1:9010/api/v1/watch/wallets/${walletId}/activity`,
    );
    if (cursor) url.searchParams.set("cursor", cursor);
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) }),
      payload = await r.json();
    if (!r.ok || payload.code !== 0) throw { code: payload.code };
    assert.equal(payload.data.walletId, merged ? null : walletId);
    items.push(...payload.data.items);
    cursor = payload.data.nextCursor;
    assert.ok(!cursor || !cursors.has(cursor));
    cursors.add(cursor);
    assert.ok(cursors.size < 1000);
  } while (cursor);
  return items;
}
const stable = (row) =>
  Object.fromEntries(
    [
      "id",
      "walletId",
      "chain",
      "txHash",
      "logIndex",
      "blockTime",
      "fetchedAt",
      "tokenAddress",
      "amountRaw",
      "amountUi",
      "counterparty",
    ].map((k) => [k, row[k]]),
  );
const envFingerprint = async () => ({
  mtime: (await stat(".env")).mtimeMs,
  hash: createHash("sha256")
    .update(await readFile(".env"))
    .digest("hex"),
});
try {
  assert.ok(
    ["localhost", "127.0.0.1"].includes(
      new URL(process.env.DATABASE_URL).hostname,
    ),
  );
  const envBefore = await envFingerprint();
  const wallet = await db.watchedWallet.findUniqueOrThrow({
    where: { id: walletId },
  });
  assert.equal(wallet.chain, "solana");
  assert.equal(wallet.address, address);
  assert.equal(wallet.label, "Cooker.hl | 版本之子");
  const before = await db.watchedWalletEvent.findMany({
    where: { walletId, chain: "solana" },
  });
  report.before = stats(before);
  const selected = [
    ...new Set([
      ...signatures,
      ...before
        .filter(
          (e) =>
            [mint, otherMint].includes(e.tokenAddress) ||
            ["BUY", "SELL"].includes(e.direction),
        )
        .map((e) => e.txHash),
    ]),
  ];
  assert.equal(
    await rpc.read("solana", "getGenesisHash", []),
    "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  );
  for (const txHash of selected) {
    try {
      const tx = await rpc.read("solana", "getTransaction", [
        txHash,
        {
          encoding: "jsonParsed",
          commitment: "finalized",
          maxSupportedTransactionVersion: 1,
        },
      ]);
      if (!tx) throw { code: "WATCH_RPC_DATA_UNAVAILABLE" };
      const events = parseSolana(tx, address, txHash);
      report.transactionsRead.push(txHash);
      await db.$transaction(async (client) => {
        report.upgraded += await upgradeWatchSwaps(
          client,
          walletId,
          "solana",
          events,
        );
        // Only new authenticated Pump credit identities may be inserted. No old
        // wrap/close/rent transfers are recreated or rewritten by this repair.
        const credits = events.filter(
          (e) =>
            e.logIndex.startsWith("native:pump:") &&
            e.direction === "BUY" &&
            e.source === "SOLANA_RPC_PUMPFUN_BONDING_SWAP" &&
            e.tradeId,
        );
        if (credits.length)
          report.insertedProvenNativeCredits += (
            await client.watchedWalletEvent.createMany({
              data: credits.map((e) => ({
                ...e,
                walletId,
                chain: "solana",
                fetchedAt: new Date(),
              })),
              skipDuplicates: true,
            })
          ).count;
        await enrichWatchEvents(client, walletId, "solana", events);
      });
    } catch (error) {
      const code = safeCode(error);
      (code.startsWith("WATCH_RPC_")
        ? report.externalErrors
        : report.localErrors
      ).push({ txHash, code });
      if (code.includes("RATE_LIMITED")) {
        report.stoppedOnQuota = true;
        break;
      }
    }
  }
  if (!report.stoppedOnQuota) {
    const all = await db.watchedWalletEvent.findMany({
      where: { walletId, chain: "solana" },
    });
    await metadata.enrich("solana", all);
    report.metadataFailures = [
      ...new Set(all.map((e) => e.metadataErrorCode).filter(Boolean)),
    ];
    for (const code of report.metadataFailures)
      report.externalErrors.push({ stage: "metadata", code });
    await db.$transaction((client) =>
      enrichWatchEvents(client, walletId, "solana", all),
    );
  }
  const after = await db.watchedWalletEvent.findMany({
    where: { walletId, chain: "solana" },
  });
  report.database = stats(after);
  report.walletUnchanged =
    JSON.stringify(wallet) ===
    JSON.stringify(
      await db.watchedWallet.findUnique({ where: { id: walletId } }),
    );
  report.envUnchanged =
    JSON.stringify(envBefore) === JSON.stringify(await envFingerprint());
  report.historicalIdentityAndAmountsUnchanged = before.every((old) => {
    const row = after.find((e) => e.id === old.id);
    return row && JSON.stringify(stable(old)) === JSON.stringify(stable(row));
  });
  report.verifiedTradesNotReversed = before
    .filter((e) => ["BUY", "SELL"].includes(e.direction))
    .every((old) =>
      after.some(
        (e) =>
          e.id === old.id &&
          e.direction === old.direction &&
          e.source === old.source,
      ),
    );
  assert.ok(
    report.walletUnchanged &&
      report.envUnchanged &&
      report.historicalIdentityAndAmountsUnchanged &&
      report.verifiedTradesNotReversed,
  );
  try {
    const api = await apiActivity();
    report.api = stats(api);
    report.mergedApi = stats(await apiActivity(true));
    report.acceptance = signatures.map((txHash) => ({
      txHash,
      items: api.filter((e) => e.txHash === txHash),
    }));
    report.otherMint = api.filter((e) => e.tokenAddress === otherMint);
    report.metadata = [...new Set(api.map((e) => e.tokenAddress))].map(
      (address) => {
        const e = api.find((e) => e.tokenAddress === address);
        return {
          address,
          symbol: e.tokenSymbol,
          name: e.tokenName,
          imageUrl: e.imageUrl,
          metadataSource: e.metadataSource,
          metadataErrorCode: e.metadataErrorCode,
        };
      },
    );
    report.apiHasTradeFields = api
      .filter((e) => ["BUY", "SELL"].includes(e.direction))
      .every((e) => e.tradeId && e.quoteAmountUi && e.priceQuote);
  } catch (error) {
    report.localErrors.push({ stage: "local-api", code: safeCode(error) });
  }
} catch (error) {
  const code = safeCode(error);
  (code.startsWith("WATCH_RPC_")
    ? report.externalErrors
    : report.localErrors
  ).push({ stage: "repair", code });
} finally {
  await db.$disconnect();
  await network.onModuleDestroy();
  await writeFile(
    new URL(
      "../../logs/server-watch-activity-trades-live.json",
      import.meta.url,
    ),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      ...report,
      acceptance: undefined,
      otherMint: undefined,
      metadata: undefined,
    }),
  );
  if (report.localErrors.length || report.externalErrors.length)
    process.exitCode = 1;
}
