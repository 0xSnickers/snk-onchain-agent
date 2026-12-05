import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const api = "http://127.0.0.1:9010/api/v1";
const target = {
  id: "4b1ba225-2807-4410-a571-0aa33f253d18",
  chain: "solana",
  address: "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6",
  label: "Cooker.hl | 版本之子",
};
async function get(path) {
  const response = await fetch(api + path, {
    signal: AbortSignal.timeout(10000),
  });
  return { status: response.status, body: await response.json() };
}
function summarize(response) {
  const data = response.body.data;
  const items = data?.items ?? [];
  return {
    httpStatus: response.status,
    code: response.body.code,
    state: data?.state ?? "ERROR",
    count: items.length,
    directionCounts: Object.fromEntries(
      ["BUY", "SELL", "TRANSFER", "UNKNOWN"].map((d) => [
        d,
        items.filter((i) => i.direction === d).length,
      ]),
    ),
    sources: [...new Set(items.map((i) => i.source))],
    fetchedAt: data?.fetchedAt ?? null,
    coverage: data?.coverage ?? null,
    hasMore: Boolean(data?.nextCursor),
  };
}
async function allPages(path) {
  let cursor = null,
    pages = 0;
  const items = [],
    summaries = [];
  do {
    const response = await get(
      path + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
    );
    summaries.push(summarize(response));
    pages++;
    if (response.status !== 200)
      return { summary: summaries[0], pages, error: true };
    items.push(...response.body.data.items);
    cursor = response.body.data.nextCursor;
    assert.ok(pages < 1000, "Pagination did not terminate");
  } while (cursor);
  assert.equal(
    new Set(items.map((i) => i.id)).size,
    items.length,
    "Duplicate pagination items",
  );
  const summary = summarize({
    status: 200,
    body: {
      code: 0,
      data: {
        items,
        state: summaries[0].state,
        fetchedAt: summaries[0].fetchedAt,
        coverage: summaries[0].coverage,
      },
    },
  });
  return { summary, pages, error: false };
}
await mkdir(new URL("../../logs/", import.meta.url), { recursive: true });
const before = await get("/watch/wallets?chain=solana");
assert.equal(before.status, 200);
const record = before.body.data.items.find((w) => w.id === target.id);
assert.ok(
  record &&
    Object.entries(target).every(([key, value]) => record[key] === value),
  "Protected user record must match brief",
);
const health = await get("/health");
const merged = await allPages("/watch/activity?chain=solana&direction=ALL");
const single = await allPages(
  `/watch/wallets/${target.id}/activity?direction=ALL`,
);
const buy = await allPages(
  `/watch/wallets/${target.id}/activity?direction=BUY`,
);
const sell = await allPages(
  `/watch/wallets/${target.id}/activity?direction=SELL`,
);
const bscWallets = await get("/watch/wallets?chain=bsc");
const bsc = await get("/watch/activity?chain=bsc");
const invalid = await get("/watch/activity?chain=solana&direction=INVALID");
const after = await get("/watch/wallets?chain=solana");
assert.deepEqual(
  after.body.data.items.find((w) => w.id === target.id),
  record,
  "Protected record changed",
);
const result = {
  sampledAt: new Date().toISOString(),
  timezone: "Asia/Shanghai",
  mode: "READ_ONLY_LOCAL_API",
  health: { httpStatus: health.status, database: health.body.data?.database },
  protectedRecord: {
    id: target.id,
    matchesBrief: true,
    unchangedDuringVerification: true,
  },
  watchWalletCounts: {
    solana: after.body.data.items.length,
    bsc: bscWallets.body.data?.items?.length ?? null,
  },
  mergedSolana: merged,
  protectedWallet: single,
  buy,
  sell,
  bsc: summarize(bsc),
  invalidDirection: { httpStatus: invalid.status, code: invalid.body.code },
  limitations: [
    "TRANSFER means observed asset change, not a verified swap",
    "Bounded RPC coverage; no claim of complete history",
    "No prices, images, holdings or performance fabricated",
  ],
};
await writeFile(
  new URL("../../logs/server-watch-activity-p1-live.json", import.meta.url),
  JSON.stringify(result, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    saved: "logs/server-watch-activity-p1-live.json",
    protectedRecordUnchanged: true,
    solanaState: single.summary.state,
    count: single.summary.count,
    directions: single.summary.directionCounts,
    sources: single.summary.sources,
  }),
);
assert.equal(health.status, 200);
assert.ok(
  !merged.error && !single.error && !buy.error && !sell.error,
  "Live RPC error recorded in sanitized JSON",
);
assert.equal(invalid.status, 400);
