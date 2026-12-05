import "reflect-metadata";
import "dotenv/config";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
const require = createRequire(import.meta.url);
const { NetworkService } = require("../dist/common/network.service");
const { WatchRpcProvider } = require("../dist/modules/watch/watch-rpc.provider");
const { parseSolana } = require("../dist/modules/watch/watch-solana-parser");
const { upgradeWatchSwaps } = require("../dist/modules/watch/watch-swap-upgrade");
const { enrichWatchEvents } = require("../dist/modules/watch/watch-event-enrichment");
const walletId = "4b1ba225-2807-4410-a571-0aa33f253d18";
const address = "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6";
const prefixes = ["2KSDKxs4", "3CvgAU8Q", "3uo6VH36", "YGQXv6St", "4jSfDWrn", "23CtykFH", "5yAEzVSb", "3z1bx8uQ", "hM4AuEUw"];
const protectedPrefixes = ["21huGgZU", "4BpW3adY", "35bQBVtL"];
const apply = process.argv.includes("--apply");
const verifyOnly = process.argv.includes("--verify-only");
const prior = verifyOnly ? JSON.parse(await readFile(new URL("../../logs/server-watch-activity-remaining-swaps-live.json", import.meta.url), "utf8")) : null;
const day = { walletId, chain: "solana", blockTime: { gte: new Date("2026-11-26T16:00:00Z"), lt: new Date("2026-11-27T16:00:00Z") } };
const report = { ...(prior ?? {}), sampledAt: new Date().toISOString(), mode: verifyOnly ? "VERIFY_EXISTING_REPAIR" : apply ? "RECONCILE_EXISTING_EVENTS" : "DRY_RUN", walletId,
  date: "2026-11-27", timeZone: "Asia/Shanghai", rpcTransactionsRead: prior?.rpcTransactionsRead ?? [], externalErrors: [], localErrors: [] };
const db = new PrismaClient(), network = new NetworkService(), rpc = new WatchRpcProvider(network);
const envHash = async () => createHash("sha256").update(await readFile(".env")).digest("hex");
const stable = (e) => Object.fromEntries(["id", "walletId", "chain", "txHash", "logIndex", "blockTime", "fetchedAt", "tokenAddress", "amountRaw", "amountUi", "counterparty", "valueUsd"].map((k) => [k, e[k]]));
const projection = (e) => Object.fromEntries(["txHash", "logIndex", "tokenAddress", "tokenSymbol", "amountUi", "direction", "source", "tradeId", "tradeAmountUi", "quoteTokenAddress", "quoteTokenSymbol", "quoteAmountUi", "priceQuote", "valueUsd"].map((k) => [k, e[k] ?? null]));
async function activity(direction) {
  const items = [], cursors = new Set();
  let cursor, status;
  do {
    const url = new URL(`http://127.0.0.1:9010/api/v1/watch/wallets/${walletId}/activity`);
    url.searchParams.set("date", "2026-11-27");
    url.searchParams.set("direction", direction);
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    const payload = await response.json();
    assert.ok(response.ok && payload.code === 0, "LOCAL_ACTIVITY_API_ERROR");
    const { items: page, nextCursor, ...state } = payload.data;
    assert.equal(state.walletId, walletId);
    status ??= state;
    items.push(...page);
    cursor = nextCursor;
    assert.ok(!cursor || !cursors.has(cursor), "LOCAL_CURSOR_LOOP");
    cursors.add(cursor);
    assert.ok(cursors.size < 100, "LOCAL_PAGE_LIMIT");
  } while (cursor);
  return { ...status, items };
}
try {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL).hostname));
  const fingerprint = await envHash();
  const wallet = await db.watchedWallet.findUniqueOrThrow({ where: { id: walletId } });
  assert.equal(wallet.chain, "solana"); assert.equal(wallet.address, address); assert.equal(wallet.label, "Cooker.hl | 版本之子");
  const checkpoint = await db.watchCollectionJob.findUnique({ where: { walletId }, select: { cursor: true } });
  const dayJobs = await db.watchDayJob.findMany({ where: { walletId, date: "2026-11-27" }, orderBy: { date: "asc" } });
  const before = await db.watchedWalletEvent.findMany({ where: day, orderBy: { id: "asc" } });
  if (verifyOnly) {
    report.repairSampledAt = prior.repairSampledAt ?? prior.sampledAt;
    report.priorAcceptanceIssue = "Initial local assertion compared API target rows against both target/native legs; corrected to the existing native-counter-leg filter. Day-job invariant is scoped to the requested day so concurrent UI queries for other dates do not fail verification.";
  } else {
  const signatures = [...new Set(before.filter((e) => prefixes.some((p) => e.txHash.startsWith(p))).map((e) => e.txHash))];
  assert.equal(signatures.length, prefixes.length);
  for (const p of protectedPrefixes) assert.ok(before.some((e) => e.txHash.startsWith(p) && ["BUY", "SELL"].includes(e.direction)));
  if (await rpc.read("solana", "getGenesisHash", []) !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d") throw { code: "WATCH_RPC_CHAIN_MISMATCH" };
  const parsed = [];
  // No retry or provider fallback. Any quota/error aborts before database writes.
  for (const signature of signatures) {
    const tx = await rpc.read("solana", "getTransaction", [signature, { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 1 }]);
    if (!tx) throw { code: "WATCH_RPC_DATA_UNAVAILABLE" };
    const events = parseSolana(tx, address, signature);
    assert.ok(events.length && events.every((e) => e.blockTime >= day.blockTime.gte && e.blockTime < day.blockTime.lt));
    report.rpcTransactionsRead.push(signature);
    parsed.push(...events);
  }
  const symbols = new Map(before.filter((e) => e.tokenSymbol).map((e) => [e.tokenAddress, e.tokenSymbol]));
  for (const e of parsed) if (e.tradeId && e.quoteTokenAddress) e.quoteTokenSymbol ||= symbols.get(e.quoteTokenAddress) ?? null;
  const existing = parsed.filter((e) => before.some((old) => old.txHash === e.txHash && old.logIndex === e.logIndex && old.tokenAddress === e.tokenAddress && old.amountRaw === e.amountRaw));
  report.provenNativeCreditsNotInserted = parsed.filter((e) => !existing.includes(e) && e.direction === "BUY" && e.tokenAddress === "native").map(projection);
  for (const prefix of prefixes.slice(0, 6)) {
    const trades = existing.filter((e) => e.txHash.startsWith(prefix) && ["BUY", "SELL"].includes(e.direction));
    assert.ok(trades.length && trades.every((e) => e.tradeId && e.tradeAmountUi && e.quoteTokenAddress && e.quoteAmountUi && e.priceQuote));
  }
  report.before = before.filter((e) => signatures.includes(e.txHash)).map(projection);
  report.decoded = existing.map(projection);
  if (apply) await db.$transaction(async (tx) => {
    const current = await tx.watchedWalletEvent.findMany({ where: day, orderBy: { id: "asc" } });
    assert.deepEqual(current, before, "LOCAL_CONCURRENT_EVENT_CHANGE");
    await upgradeWatchSwaps(tx, walletId, "solana", existing);
    await enrichWatchEvents(tx, walletId, "solana", existing);
    const once = await tx.watchedWalletEvent.findMany({ where: day, orderBy: { id: "asc" } });
    assert.deepEqual(once.map(stable), before.map(stable));
    for (const p of protectedPrefixes) assert.deepEqual(once.filter((e) => e.txHash.startsWith(p)), before.filter((e) => e.txHash.startsWith(p)));
    await upgradeWatchSwaps(tx, walletId, "solana", existing);
    await enrichWatchEvents(tx, walletId, "solana", existing);
    assert.deepEqual(await tx.watchedWalletEvent.findMany({ where: day, orderBy: { id: "asc" } }), once, "LOCAL_NON_IDEMPOTENT_REPAIR");
    report.idempotent = true;
  });
  }
  const after = await db.watchedWalletEvent.findMany({ where: day, orderBy: { id: "asc" } });
  if (!verifyOnly) report.changed = after.filter((e) => JSON.stringify(e) !== JSON.stringify(before.find((b) => b.id === e.id))).map(projection);
  assert.deepEqual(after.map(stable), before.map(stable)); report.identityAndAmountsUnchanged = true;
  assert.deepEqual(await db.watchedWallet.findUniqueOrThrow({ where: { id: walletId } }), wallet); report.walletUnchanged = true;
  assert.deepEqual(await db.watchCollectionJob.findUnique({ where: { walletId }, select: { cursor: true } }), checkpoint); report.cursorUnchanged = true;
  assert.deepEqual(await db.watchDayJob.findMany({ where: { walletId, date: "2026-11-27" }, orderBy: { date: "asc" } }), dayJobs); report.dayJobsUnchanged = true;
  assert.equal(await envHash(), fingerprint); report.envUnchanged = true;
  report.trade = await activity("TRADE"); report.all = await activity("ALL");
  assert.equal(report.trade.state, "READY"); assert.equal(report.trade.dayWindow.complete, true);
  assert.equal(report.trade.coverage, "SOLANA_DAY_ADDRESS_SIGNATURES");
  for (const p of protectedPrefixes) assert.ok(report.trade.items.some((e) => e.txHash.startsWith(p)));
  assert.ok(report.trade.items.every((e) => ["BUY", "SELL"].includes(e.direction) && !["TTWO", "SPCX", "BTC"].includes(e.tokenSymbol)));
  assert.deepEqual(new Set(report.trade.items.map((e) => e.id)), new Set(after.filter((e) => ["BUY", "SELL"].includes(e.direction) && !(e.tokenAddress === "native" && e.tradeId && e.quoteTokenAddress)).map((e) => e.id)));
  report.databaseTradeLegs = after.filter((e) => ["BUY", "SELL"].includes(e.direction)).length;
  if (apply || verifyOnly) {
    const expected = { "2KSDKxs4": ["TOGI", "BUY", "21232916.701502", "15.000000000"], "3CvgAU8Q": ["TOGI", "SELL", "15924687.526126", "20.658926232"], "3uo6VH36": ["TOGI", "SELL", "5308229.175376", "8.042000802"], "YGQXv6St": ["Duh", "SELL", "29728174.736269", "5.308382983"], "4jSfDWrn": ["Kuro", "BUY", "16927348.785583", "30.000000000"], "23CtykFH": ["Kuro", "SELL", "16927348.785583", "2.619744004"] };
    for (const [prefix, [symbol, direction, amount, quote]] of Object.entries(expected)) {
      const e = report.trade.items.find((e) => e.txHash.startsWith(prefix) && e.tokenSymbol === symbol);
      assert.ok(e); assert.equal(e.direction, direction); assert.equal(e.tradeAmountUi, amount); assert.equal(e.quoteTokenAddress, "native"); assert.equal(e.quoteTokenSymbol, "SOL"); assert.equal(e.quoteAmountUi, quote);
    }
    for (const prefix of prefixes.slice(0, 6)) assert.ok(report.trade.items.some((e) => e.txHash.startsWith(prefix) && e.tradeId && e.tradeAmountUi && e.quoteTokenSymbol && e.quoteAmountUi && e.priceQuote));
    for (const prefix of prefixes.slice(6)) assert.ok(report.all.items.filter((e) => e.txHash.startsWith(prefix)).every((e) => e.direction === "TRANSFER"));
  }
  delete report.localErrorKind;
  delete report.localErrorLocation;
  report.acceptance = "PASSED";
} catch (error) {
  const external = /^WATCH_RPC_[A-Z_]+$/.test(error?.code ?? "");
  (external ? report.externalErrors : report.localErrors).push(external ? error.code : "LOCAL_REPAIR_OR_ACCEPTANCE_ERROR");
  if (!external) report.localErrorLocation = error?.stack?.split("\n").find((line) => line.includes("watch-activity-remaining-swaps-live.mjs:"))?.trim();
  if (!external) report.localErrorKind = error?.code === "ERR_ASSERTION" ? "ASSERTION_FAILED" : "LOCAL_SCRIPT_ERROR";
  if (external) report.providerResetTime = "Not supplied by provider; no retries performed";
  report.acceptance = "FAILED"; process.exitCode = 1;
} finally {
  await db.$disconnect(); await network.onModuleDestroy();
  await writeFile(new URL("../../logs/server-watch-activity-remaining-swaps-live.json", import.meta.url), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ mode: report.mode, acceptance: report.acceptance, rpcTransactionsRead: report.rpcTransactionsRead.length,
    changed: report.changed?.length, tradeLegs: report.trade?.items.length, tradeTransactions: new Set(report.trade?.items.map((e) => e.txHash)).size, databaseTradeLegs: report.databaseTradeLegs,
    externalErrors: report.externalErrors, localErrors: report.localErrors }));
}
