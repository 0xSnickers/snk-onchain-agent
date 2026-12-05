// Read-only acceptance: existing loopback HTTP GETs and protected-record SELECTs.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(import.meta.url);
require("dotenv").config({ path: resolve(root, "server/.env"), quiet: true });
const { PrismaClient } = require("@prisma/client");
const { parseUnits } = require("ethers");
const db = new PrismaClient();
const report = {
  startedAt: new Date().toISOString(),
  mode: "read-only-existing-services",
  authOrTradeCalled: false,
  manualRestart: false,
  localFailures: [],
  externalFailures: [],
  chains: [],
};
const mask = (address) =>
  typeof address === "string" && address.length > 12
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : null;
const decimal = (value) =>
  typeof value === "string" && /^\d+(\.\d+)?$/.test(value) ? value : null;
const code = (body) =>
  body?.code === 0
    ? 0
    : typeof body?.code === "string" && /^[A-Z][A-Z0-9_]{0,79}$/.test(body.code)
      ? body.code
      : "INVALID_RESPONSE";
async function get(path) {
  try {
    const response = await fetch(`http://127.0.0.1:9010/api/v1${path}`, {
      signal: AbortSignal.timeout(45000),
    });
    return { http: response.status, body: await response.json() };
  } catch {
    return { http: null, body: { code: "HTTP_READ_FAILED" } };
  }
}
async function envSnapshot() {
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
}
async function protectedSnapshot() {
  return {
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
  };
}
function localFailure(code) {
  report.localFailures.push({ code });
}

try {
  const envBefore = await envSnapshot();
  let before;
  try {
    before = await protectedSnapshot();
  } catch {
    localFailure("PROTECTED_RECORD_READ_FAILED");
  }
  const [status, bsc, solana, config] = await Promise.all([
    get("/wallet/status"),
    get("/wallet/holdings?chain=bsc"),
    get("/wallet/holdings?chain=solana"),
    get("/agent/config"),
  ]);
  report.status = {
    http: status.http,
    code: code(status.body),
    connected: status.body.data?.status === "CONNECTED",
  };
  if (code(status.body) !== 0)
    report.externalFailures.push({
      endpoint: "status",
      code: code(status.body),
    });
  report.executionEnabled = config.body.data?.executionEnabled ?? null;
  if (report.executionEnabled !== false)
    localFailure("EXECUTION_DISABLED_NOT_CONFIRMED");
  for (const [chain, result] of [
    ["bsc", bsc],
    ["solana", solana],
  ]) {
    const data = result.body.data;
    const asset = data?.assets?.find(
      (a) =>
        a.kind === "NATIVE" && a.symbol === (chain === "bsc" ? "BNB" : "SOL"),
    );
    const price = decimal(
      chain === "bsc" ? data?.bnbPriceUsd : data?.solPriceUsd,
    );
    const row = {
      chain,
      http: result.http,
      code: code(result.body),
      connected: report.status.connected,
      address: mask(data?.address),
      coverage: data?.coverage === "NATIVE_ONLY" ? "NATIVE_ONLY" : null,
      addressSource:
        data?.addressSource === "WALLET_STATUS_ADDRESSES"
          ? "WALLET_STATUS_ADDRESSES"
          : null,
      nativeBalanceReturned: Boolean(decimal(asset?.balance)),
      bnbPriceUsd: decimal(data?.bnbPriceUsd),
      solPriceUsd: decimal(data?.solPriceUsd),
      valueUsd: decimal(asset?.valueUsd),
      freshQuoteFilled: Boolean(price && decimal(asset?.valueUsd)),
      // The API does not expose raw round timestamps; backend validation precedes caching.
      freshnessBasis: "backend-round-validation-with-20s-holdings-cache",
      rawRoundTimestampExposed: false,
      integerValuationMatches: null,
    };
    if (price && row.valueUsd && asset?.balance) {
      const tokenDecimals = chain === "bsc" ? 18 : 9;
      row.integerValuationMatches =
        parseUnits(row.valueUsd, 36) ===
        (parseUnits(asset.balance, tokenDecimals) * parseUnits(price, 36)) /
          10n ** BigInt(tokenDecimals);
      if (!row.integerValuationMatches) localFailure("VALUATION_MISMATCH");
    }
    if (data) {
      const addressMatch = status.body.data?.addresses?.some(
        (a) =>
          a.binanceChainId === (chain === "bsc" ? "56" : "CT_501") &&
          (chain === "bsc"
            ? a.address.toLowerCase() === data.address?.toLowerCase()
            : a.address === data.address),
      );
      if (
        !addressMatch ||
        row.coverage !== "NATIVE_ONLY" ||
        !row.nativeBalanceReturned ||
        row.addressSource !== "WALLET_STATUS_ADDRESSES"
      )
        localFailure("HOLDINGS_CONTRACT_MISMATCH");
      if (chain === "solana" && data.bnbPriceUsd !== null)
        localFailure("SOL_PRICE_FIELD_MISMATCH");
      if (!row.freshQuoteFilled)
        report.externalFailures.push({
          chain,
          code: "PRICE_UNAVAILABLE_OR_INVALID",
          balancePreserved: row.nativeBalanceReturned,
        });
    } else if (code(result.body) !== "WALLET_NOT_CONNECTED") {
      report.externalFailures.push({ chain, code: code(result.body) });
    }
    report.chains.push(row);
  }
  if (before) {
    try {
      const after = await protectedSnapshot();
      report.protectedRecords = {
        cookerPresent: after.cooker.length > 0,
        sessionIds: after.sessions.map((s) => s.id),
        unchanged: JSON.stringify(before) === JSON.stringify(after),
      };
      if (
        !report.protectedRecords.unchanged ||
        !report.protectedRecords.cookerPresent ||
        JSON.stringify(report.protectedRecords.sessionIds) !==
          JSON.stringify(["w1", "w2", "w3"])
      )
        localFailure("PROTECTED_RECORD_CHECK_FAILED");
    } catch {
      localFailure("PROTECTED_RECORD_READ_FAILED");
    }
  }
  report.envUnchangedDuringAcceptance = (await envSnapshot()) === envBefore;
  if (!report.envUnchangedDuringAcceptance) localFailure("ENV_CHANGED");
  report.serviceHealth = { backend: (await get("/health")).http };
  try {
    report.serviceHealth.mobile = (
      await fetch("http://127.0.0.1:8081/", {
        signal: AbortSignal.timeout(10000),
      })
    ).status;
  } catch {
    report.serviceHealth.mobile = null;
  }
  report.stillConnected =
    (await get("/wallet/status")).body.data?.status === "CONNECTED";
} catch {
  localFailure("ACCEPTANCE_FAILED_NO_RAW_DETAILS");
} finally {
  await db.$disconnect();
  report.completedAt = new Date().toISOString();
  await mkdir(resolve(root, "logs"), { recursive: true });
  await writeFile(
    resolve(root, "logs/server-chainlink-native-price-live.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report));
  if (report.localFailures.length) process.exitCode = 1;
}
