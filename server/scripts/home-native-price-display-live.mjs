// Read-only acceptance: GET existing loopback APIs; no auth, trade or restart.
import { createRequire } from "node:module";
import { writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const { parseUnits } = require("ethers");
const root = fileURLToPath(new URL("../../", import.meta.url));
const report = {
  startedAt: new Date().toISOString(),
  mode: "read-only-existing-loopback-http-get",
  authOrTradeCalled: false,
  manualRestart: false,
  localFailures: [],
  externalFailures: [],
  prerequisites: [],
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
const statusSummary = (result) => ({
  http: result.http,
  code: code(result.body),
  connected: result.body?.data?.status === "CONNECTED",
});
const fail = (code, chain) => report.localFailures.push({ code, chain });
function unavailable(endpoint, result) {
  const errorCode = code(result.body);
  const entry = { endpoint, http: result.http, code: errorCode };
  if (["WALLET_NOT_CONNECTED", "WALLET_ADDRESS_MISSING"].includes(errorCode))
    report.prerequisites.push(entry);
  else if (
    /^(TOKEN_RPC_|NETWORK_|BAW_)/.test(String(errorCode)) ||
    ["HTTP_READ_FAILED", "COMMAND_FAILED"].includes(errorCode)
  )
    report.externalFailures.push(entry);
  else report.localFailures.push(entry);
}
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
function inspect(chain, result, status) {
  const data = result.body?.data;
  const assets = Array.isArray(data?.assets) ? data.assets : [];
  const asset = assets.find(
    (a) =>
      a.kind === "NATIVE" && a.symbol === (chain === "bsc" ? "BNB" : "SOL"),
  );
  const fields = ["bnbPriceUsd", "solPriceUsd"];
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
    priceFieldsPresent: Object.fromEntries(
      fields.map((key) => [key, Boolean(data && Object.hasOwn(data, key))]),
    ),
    bnbPriceUsd: decimal(data?.bnbPriceUsd),
    solPriceUsd: decimal(data?.solPriceUsd),
    bothQuotesFilled: fields.every((key) => decimal(data?.[key]) !== null),
    nativeBalance: decimal(asset?.balance),
    nativeValueUsd: decimal(asset?.valueUsd),
    onlyCurrentNativeAsset: assets.length === 1 && Boolean(asset),
    integerValuationMatches: null,
    freshnessBasis: "existing-backend-round-validation-and-20s-holdings-cache",
    rawRoundTimestampExposed: false,
  };
  if (!data || result.http !== 200 || row.code !== 0) {
    unavailable(`holdings:${chain}`, result);
    return row;
  }
  const addressMatch = status.body?.data?.addresses?.some(
    (a) =>
      a.binanceChainId === (chain === "bsc" ? "56" : "CT_501") &&
      typeof a.address === "string" &&
      typeof data.address === "string" &&
      (chain === "bsc"
        ? a.address.toLowerCase() === data.address.toLowerCase()
        : a.address === data.address),
  );
  if (
    !addressMatch ||
    !row.coverage ||
    !row.addressSource ||
    row.nativeBalance === null ||
    !row.onlyCurrentNativeAsset
  )
    fail("HOLDINGS_CONTRACT_MISMATCH", chain);
  for (const field of fields) {
    if (
      !row.priceFieldsPresent[field] ||
      (data[field] !== null &&
        (decimal(data[field]) === null || !/[1-9]/.test(data[field])))
    )
      fail(
        `INVALID_${field === "bnbPriceUsd" ? "BNB" : "SOL"}_PRICE_FIELD`,
        chain,
      );
    else if (data[field] === null)
      report.externalFailures.push({
        chain,
        field,
        code: "PRICE_UNAVAILABLE",
        balancePreserved: row.nativeBalance !== null,
      });
  }
  const price = row[chain === "bsc" ? "bnbPriceUsd" : "solPriceUsd"];
  if (
    price !== null &&
    row.nativeBalance !== null &&
    row.nativeValueUsd !== null
  ) {
    try {
      const tokenDecimals = chain === "bsc" ? 18 : 9;
      const priceDecimals = price.split(".")[1]?.length ?? 0;
      row.integerValuationMatches =
        parseUnits(row.nativeValueUsd, tokenDecimals + priceDecimals) ===
        parseUnits(row.nativeBalance, tokenDecimals) *
          parseUnits(price, priceDecimals);
    } catch {
      row.integerValuationMatches = false;
    }
    if (!row.integerValuationMatches) fail("VALUATION_MISMATCH", chain);
  } else if (price !== null || asset?.valueUsd !== null) {
    fail("VALUATION_CONTRACT_MISMATCH", chain);
  }
  return row;
}
try {
  const [status, bsc, solana, config] = await Promise.all([
    get("/wallet/status"),
    get("/wallet/holdings?chain=bsc"),
    get("/wallet/holdings?chain=solana"),
    get("/agent/config"),
  ]);
  report.status = statusSummary(status);
  if (code(status.body) !== 0) unavailable("status", status);
  report.executionEnabled =
    config.body?.data?.executionEnabled === false
      ? false
      : config.body?.data?.executionEnabled === true
        ? true
        : null;
  if (report.executionEnabled !== false)
    fail("EXECUTION_DISABLED_NOT_CONFIRMED");
  report.chains = [
    inspect("bsc", bsc, status),
    inspect("solana", solana, status),
  ];
  const [finalStatus, health] = await Promise.all([
    get("/wallet/status"),
    get("/health"),
  ]);
  report.finalStatus = statusSummary(finalStatus);
  report.serviceHealth = { backend: health.http };
  if (health.http !== 200) unavailable("health", health);
  if (report.status.connected && !report.finalStatus.connected)
    report.prerequisites.push({ code: "CONNECTION_CHANGED_DURING_ACCEPTANCE" });
} catch {
  fail("ACCEPTANCE_FAILED_NO_RAW_DETAILS");
} finally {
  report.completedAt = new Date().toISOString();
  await mkdir(resolve(root, "logs"), { recursive: true });
  await writeFile(
    resolve(root, "logs/server-home-native-price-display-live.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report));
  if (report.localFailures.length) process.exitCode = 1;
}
