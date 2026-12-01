// Read-only requests to the existing Nest only. No env, RPC URL or wallet access.
import { mkdir, writeFile } from "node:fs/promises";
const root = new URL("../../", import.meta.url);
const endpoint = "http://127.0.0.1:9010/api/v1";
const localTime = () =>
  new Date().toLocaleString("sv-SE", { timeZone: "Asia/Shanghai" }) + " +08:00";
const cases = [
  {
    name: "BNB-to-CAKE",
    tokenAddress: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82",
    payAsset: "BNB",
    amount: "0.001",
  },
  // Candidate only: do not claim the direct V2 pair is absent without evidence.
  {
    name: "USDT-to-CAKE-direct-pair-candidate",
    tokenAddress: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82",
    payAsset: "USDT",
    amount: "1",
  },
];
const report = {
  sampledAtAsiaShanghai: localTime(),
  readOnly: true,
  warning:
    "Expired snapshot; never reuse as a current quote. No swap/approve/sign/broadcast.",
  results: [],
};
for (const item of cases) {
  try {
    const response = await fetch(endpoint + "/market/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chain: "bsc",
        tokenAddress: item.tokenAddress,
        payAsset: item.payAsset,
        amount: item.amount,
        slippage: "0.5",
      }),
      signal: AbortSignal.timeout(45000),
    });
    const body = await response.json();
    const q = body.data;
    // Deliberate allowlist; no raw envelope/error/URL/credentials/calldata saved.
    const combined = String(q?.warning ?? body.message ?? "");
    const limited = /Li.Fi rate limited|429/.test(combined);
    const noDirectPair = /No direct PancakeSwap V2 pair/.test(combined);
    report.results.push({
      ...item,
      sampledAtAsiaShanghai: localTime(),
      status: response.status,
      code: body.code,
      dex: q?.dex ?? null,
      venue: q?.venue ?? null,
      source: q?.source ?? null,
      outAmount: q?.outAmount ?? null,
      outAmountRaw: q?.outAmountRaw ?? null,
      unsignedRoute: {
        to: q?.unsignedRoute?.to ?? null,
        available: q?.unsignedRoute?.available ?? false,
      },
      lifiRateLimited: limited,
      noDirectPancakePairProven: noDirectPair,
      failure:
        body.code === 0
          ? null
          : "API quote failed; inspect code, no raw upstream error retained",
    });
    if (limited) {
      report.quota =
        "Li.Fi 429 observed; stopped further probes; reset time not provided by local API";
      break;
    }
  } catch {
    report.results.push({
      ...item,
      sampledAtAsiaShanghai: localTime(),
      code: "LOCAL_PROBE_FAILED",
      failure: "Loopback API unavailable or timed out",
    });
    break;
  }
}
report.noDirectPairCase = report.results.some(
  (r) => r.noDirectPancakePairProven,
)
  ? "Observed no-direct-pair evidence in API warning"
  : "No suitable no-direct-pair case proven in this bounded probe; do not claim coverage from live data";
await mkdir(new URL("logs/", root), { recursive: true });
await writeFile(
  new URL("logs/server-swap-aggregators-available-live.json", root),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    saved: "logs/server-swap-aggregators-available-live.json",
    probes: report.results.length,
    quota: report.quota ?? null,
  }),
);
