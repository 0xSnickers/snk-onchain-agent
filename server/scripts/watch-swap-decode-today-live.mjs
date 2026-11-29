import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const api = "http://127.0.0.1:9010/api/v1";
const baseline = JSON.parse(
  await readFile(
    new URL("../../logs/watch-swap-decode-today-before.json", import.meta.url),
    "utf8",
  ),
);
const fixtureNames = ["buy", "sell", "jupiter"];
const fixtures = await Promise.all(
  fixtureNames.map(async (name) => ({
    name,
    ...JSON.parse(
      await readFile(
        new URL(`../test/fixtures/watch-today-${name}.json`, import.meta.url),
        "utf8",
      ),
    ),
  })),
);
const output = {
  sampledAt: new Date().toISOString(),
  mode: "READ_ONLY_LOCAL_API",
  externalErrors: [],
  localErrors: [],
};
async function get(path) {
  const r = await fetch(api + path, { signal: AbortSignal.timeout(10000) });
  const body = await r.json();
  if (r.status !== 200) {
    const code =
      typeof body.code === "string" && /^WATCH_RPC_[A-Z_]+$/.test(body.code)
        ? body.code
        : null;
    (code ? output.externalErrors : output.localErrors).push(
      code ?? "LOCAL_API_ERROR",
    );
    throw new Error("API_READ_FAILED");
  }
  return body.data;
}
try {
  output.health = await get("/health");
  const wallet = (await get("/watch/wallets?chain=solana")).items.find(
    (w) => w.id === baseline.wallet.id,
  );
  const matchesBaseline = (w) =>
    w &&
    ["id", "chain", "address", "label", "note", "createdAt", "updatedAt"].every(
      (k) => w[k] === baseline.wallet[k],
    );
  assert.ok(matchesBaseline(wallet), "PROTECTED_WALLET_CHANGED");
  const items = [],
    states = [];
  let cursor,
    pages = 0;
  do {
    const data = await get(
      "/watch/activity?chain=solana&direction=ALL" +
        (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
    );
    items.push(...data.items);
    states.push(data.state);
    cursor = data.nextCursor;
    output.coverage = data.coverage;
    assert.ok(++pages < 1000, "PAGINATION_NOT_TERMINATED");
  } while (cursor);
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  output.pages = pages;
  output.states = states;
  output.eventCount = items.length;
  output.directionCounts = Object.fromEntries(
    ["BUY", "SELL", "TRANSFER", "UNKNOWN"].map((d) => [
      d,
      items.filter((i) => i.direction === d).length,
    ]),
  );
  output.transactions = fixtures.map(({ name, signature }) => ({
    name,
    txHash: signature,
    events: items.filter(
      (i) => i.walletId === wallet.id && i.txHash === signature,
    ),
  }));
  for (const { name, events } of output.transactions) {
    assert.ok(events.length);
    if (name === "sell")
      assert.ok(events.every((e) => e.direction === "TRANSFER"));
    else {
      assert.equal(events.filter((e) => e.direction === "BUY").length, 1);
      assert.equal(events.filter((e) => e.direction === "SELL").length, 1);
    }
  }
  const unchanged = baseline.events.every((old) => {
    const now = items.find((i) => i.id === old.id);
    return (
      now &&
      [
        "walletId",
        "chain",
        "txHash",
        "logIndex",
        "tokenAddress",
        "amountRaw",
        "amountUi",
        "blockTime",
        "fetchedAt",
      ].every((k) => now[k] === old[k])
    );
  });
  assert.ok(unchanged, "HISTORICAL_IDENTITY_OR_AMOUNT_CHANGED");
  const after = (await get("/watch/wallets?chain=solana")).items.find(
    (w) => w.id === wallet.id,
  );
  assert.deepEqual(after, wallet);
  output.protectedWallet = {
    record: after,
    unchangedFromBaseline: matchesBaseline(after),
    unchangedDuringRead: true,
  };
  output.historicalIdentityAndAmountsUnchanged = unchanged;
  output.leftovers = [
    "Nested Pump SellV3 token remains TRANSFER: opaque router also references curve; exclusive curve-write attribution unavailable",
    "Historical SOL wrap/rent/tip fragments and quantities retained; no close events inserted by backfill",
  ];
} catch {
  if (!output.externalErrors.length && !output.localErrors.length)
    output.localErrors.push("LIVE_VERIFICATION_FAILED");
  process.exitCode = 1;
} finally {
  await writeFile(
    new URL("../../logs/watch-swap-decode-today-live.json", import.meta.url),
    JSON.stringify(output, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      eventCount: output.eventCount,
      directionCounts: output.directionCounts,
      protectedWalletUnchanged: output.protectedWallet?.unchangedFromBaseline,
      externalErrors: output.externalErrors,
      localErrors: output.localErrors,
    }),
  );
}
