// Read-only acceptance against the already-running services. Never call auth or trade APIs.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(import.meta.url);
require("dotenv").config({ path: resolve(root, "server/.env"), quiet: true });
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const base = "http://127.0.0.1:9010/api/v1";
const report = {
  startedAt: new Date().toISOString(),
  timeZone: "Asia/Shanghai",
  mode: "read-only-existing-services",
  rounds: [],
  localFailures: [],
  externalFailures: [],
  authOrTradeCalled: false,
  manualRestart: false,
};
const envSnapshot = async () => {
  const hashes = {};
  for (const path of [".env", "server/.env", "web/.env", "mobile/.env"]) {
    try {
      hashes[path] = createHash("sha256")
        .update(await readFile(resolve(root, path)))
        .digest("hex");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return JSON.stringify(hashes);
};
const protectedSnapshot = async () => ({
  cooker: await db.watchedWallet.findMany({
    where: { label: { contains: "Cooker.hl", mode: "insensitive" } },
    select: { id: true, chain: true, addressNormalized: true, label: true },
    orderBy: { id: "asc" },
  }),
  sessions: await db.executorSession.findMany({
    where: { id: { in: ["w1", "w2", "w3"] } },
    select: {
      id: true,
      walletScope: true,
      role: true,
      label: true,
      paused: true,
    },
    orderBy: { id: "asc" },
  }),
});
async function get(path) {
  const start = performance.now();
  try {
    const response = await fetch(base + path, {
      signal: AbortSignal.timeout(45000),
    });
    return {
      http: response.status,
      body: await response.json(),
      elapsedMs: Math.round(performance.now() - start),
    };
  } catch {
    return {
      http: null,
      body: { code: "HTTP_READ_FAILED", data: null },
      elapsedMs: Math.round(performance.now() - start),
    };
  }
}
const code = (result) =>
  typeof result.body.code === "string" &&
  /^[A-Z][A-Z0-9_]{0,79}$/.test(result.body.code)
    ? result.body.code
    : result.body.code === 0
      ? 0
      : "INVALID_RESPONSE";

try {
  const envBefore = await envSnapshot();
  const before = await protectedSnapshot();
  assert.ok(before.cooker.length > 0);
  assert.deepEqual(
    before.sessions.map((s) => s.id),
    ["w1", "w2", "w3"],
  );
  const config = await get("/agent/config");
  report.executionEnabled = config.body.data?.executionEnabled ?? null;
  assert.equal(report.executionEnabled, false);

  // The first round is a measured read, not assumed cold: other clients may be active.
  for (const phase of ["first-measured", "immediate-repeat"]) {
    const started = Date.now();
    const start = performance.now();
    const [status, holdings] = await Promise.all([
      get("/wallet/status"),
      get("/wallet/holdings?chain=bsc"),
    ]);
    const state = status.body.data?.status;
    const value = holdings.body.data;
    const row = {
      phase,
      totalMs: Math.round(performance.now() - start),
      statusMs: status.elapsedMs,
      holdingsMs: holdings.elapsedMs,
      statusHttp: status.http,
      holdingsHttp: holdings.http,
      statusCode: code(status),
      holdingsCode: code(holdings),
      connected: state === "CONNECTED",
      coverage: value?.coverage === "NATIVE_ONLY" ? "NATIVE_ONLY" : null,
      addressSource:
        value?.addressSource === "WALLET_STATUS_ADDRESSES"
          ? "WALLET_STATUS_ADDRESSES"
          : null,
      addressMatchesStatus: Boolean(
        value?.address &&
        status.body.data?.addresses?.some(
          (a) =>
            a.binanceChainId === "56" &&
            a.address.toLowerCase() === value.address.toLowerCase(),
        ),
      ),
      holdingsSampledDuringRound: Boolean(
        value?.fetchedAt && Date.parse(value.fetchedAt) >= started,
      ),
    };
    report.rounds.push(row);
    if (code(status) !== 0)
      report.externalFailures.push({ endpoint: "status", code: code(status) });
    if (code(holdings) !== 0 && code(holdings) !== "WALLET_NOT_CONNECTED")
      report.externalFailures.push({
        endpoint: "holdings",
        code: code(holdings),
      });
    if (state && state !== "CONNECTED") {
      assert.equal(holdings.http, 409);
      assert.equal(code(holdings), "WALLET_NOT_CONNECTED");
      assert.equal(value, null);
    }
    if (state === "CONNECTED" && code(holdings) === 0) {
      assert.equal(row.coverage, "NATIVE_ONLY");
      assert.equal(row.addressSource, "WALLET_STATUS_ADDRESSES");
      assert.equal(row.addressMatchesStatus, true);
      assert.equal(value.assets.length, 1);
    }
  }
  const final = await get("/wallet/status");
  report.stillConnected = final.body.data?.status === "CONNECTED";
  const after = await protectedSnapshot();
  report.protectedRecords = {
    cookerPresent: after.cooker.length > 0,
    sessionIds: after.sessions.map((s) => s.id),
    unchanged: JSON.stringify(before) === JSON.stringify(after),
  };
  assert.equal(report.protectedRecords.unchanged, true);
  report.envUnchangedDuringAcceptance = (await envSnapshot()) === envBefore;
  assert.equal(report.envUnchangedDuringAcceptance, true);
  report.serviceHealth = { backend: (await get("/health")).http };
  try {
    const mobile = await fetch("http://127.0.0.1:8081/", {
      signal: AbortSignal.timeout(10000),
    });
    report.serviceHealth.mobile = mobile.status;
  } catch {
    report.serviceHealth.mobile = null;
  }
} catch {
  report.localFailures.push({
    code: "ACCEPTANCE_FAILED",
    message:
      "Local assertion or protected-record read failed; no raw details recorded",
  });
  process.exitCode = 1;
} finally {
  await db.$disconnect();
  report.completedAt = new Date().toISOString();
  await mkdir(resolve(root, "logs"), { recursive: true });
  await writeFile(
    resolve(root, "logs/server-connected-home-timeout-live.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      rounds: report.rounds,
      localFailures: report.localFailures.length,
      externalFailures: report.externalFailures.length,
    }),
  );
}
