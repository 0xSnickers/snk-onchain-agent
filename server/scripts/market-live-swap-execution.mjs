// REAL WRITE OPERATION: sends confirmed POST /market/swap requests.
// Requires separate explicit authorization; excluded from default verification.
// Forbidden in the 2026-11-28 first backend review-fix slice.
// The target may run older execution-capable code; a local broadcast label is no safety gate.
import { mkdir, writeFile } from "node:fs/promises";
const root = new URL("../../", import.meta.url);
const base = "http://127.0.0.1:9010/api/v1";
const cake = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";
const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
async function call(path, body) {
  try {
    const response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(60000),
    });
    const envelope = await response.json();
    // Raw messages/upstream responses are deliberately not persisted.
    return {
      status: response.status,
      code: envelope.code,
      data: envelope.data,
    };
  } catch {
    return { status: null, code: "LOCAL_PROBE_FAILED", data: null };
  }
}
const summary = (r) => ({ status: r.status, code: r.code });
const quoteInput = {
  chain: "bsc",
  tokenAddress: cake,
  payAsset: "BNB",
  amount: "0.001",
  slippage: "0.5",
};
const report = {
  fetchedAt: new Date().toISOString(),
  operation: "REAL_WRITE_REQUIRES_SEPARATE_AUTHORIZATION",
  target: base,
};
report.health = summary(await call("/health"));
const holdings = await call("/wallet/holdings");
report.holdings = {
  ...summary(holdings),
  source: holdings.data?.source ?? null,
  fetchedAt: holdings.data?.fetchedAt ?? null,
  bnbBalance:
    holdings.data?.assets?.find(
      (a) => a.kind === "NATIVE" && a.symbol === "BNB",
    )?.balance ?? null,
  failures: holdings.data?.failures?.length ?? null,
};
const sessions = await call("/delegation/sessions");
report.sessions = {
  ...summary(sessions),
  items:
    sessions.data?.map((s) => ({ id: s.id, role: s.role, online: s.online })) ??
    null,
};
report.quotes = [];
for (const input of [
  quoteInput,
  {
    chain: "solana",
    tokenAddress: mint,
    payAsset: "SOL",
    amount: "0.01",
    slippage: "0.5",
  },
]) {
  const result = await call("/market/quote", input);
  const q = result.data;
  report.quotes.push({
    chain: input.chain,
    ...summary(result),
    source: q?.source ?? null,
    outAmount: q?.outAmount ?? null,
    minOutAmount: q?.minOutAmount ?? null,
    feeAmount: q?.feeAmount ?? null,
    feeAsset: q?.feeAsset ?? null,
    blockNumber: q?.blockNumber ?? null,
    fetchedAt: q?.fetchedAt ?? null,
    unsignedRoute: q?.unsignedRoute
      ? {
          available: q.unsignedRoute.available,
          kind: q.unsignedRoute.kind,
          reason: q.unsignedRoute.reason ?? null,
          to: q.unsignedRoute.to ?? null,
          recipient: q.unsignedRoute.recipient ?? null,
          valueWei: q.unsignedRoute.valueWei ?? null,
          selector: q.unsignedRoute.data?.slice(0, 10) ?? null,
          deadline: q.unsignedRoute.deadline ?? null,
          transactionIsNull: q.unsignedRoute.transactionBase64 == null,
        }
      : null,
  });
  console.log(
    JSON.stringify({ probe: "quote", chain: input.chain, ...summary(result) }),
  );
}
report.swaps = [];
for (const input of [
  { ...quoteInput, amount: "0.1", confirmationText: "确认兑换 0.1 BNB" },
  { ...quoteInput, confirmationText: "确认兑换 0.001 BNB" },
  {
    chain: "solana",
    tokenAddress: mint,
    payAsset: "SOL",
    amount: "0.001",
    slippage: "0.5",
    confirmationText: "确认兑换 0.001 SOL",
  },
]) {
  const r = await call("/market/swap", input);
  report.swaps.push({
    chain: input.chain,
    amount: input.amount,
    ...summary(r),
    dataIsNull: r.data === null,
    txHash: r.data?.txHash ?? null,
    orderId: r.data?.orderId ?? null,
  });
  console.log(
    JSON.stringify({
      probe: "swap",
      chain: input.chain,
      amount: input.amount,
      ...summary(r),
    }),
  );
}
const wallets = await call("/watch/wallets?chain=solana");
report.cookerPreserved = {
  ...summary(wallets),
  present:
    wallets.data?.items?.some(
      (w) =>
        w.id === "4b1ba225-2807-4410-a571-0aa33f253d18" &&
        w.address === "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6",
    ) ?? null,
};
report.finalHealth = summary(await call("/health"));
report.localFailures = [...report.quotes, ...report.swaps]
  .filter(
    (r) =>
      r.status === null ||
      (r.status >= 500 && !/UPSTREAM|RPC|ASSETS/.test(String(r.code))),
  )
  .map(summary);
report.externalFailures = [...report.quotes, ...report.swaps]
  .filter((r) => r.status >= 500 && /UPSTREAM|RPC|ASSETS/.test(String(r.code)))
  .map(summary);
await mkdir(new URL("logs/", root), { recursive: true });
await writeFile(
  new URL("logs/server-live-swap-execution-live.json", root),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    saved: "logs/server-live-swap-execution-live.json",
    localFailures: report.localFailures,
    externalFailures: report.externalFailures,
  }),
);
