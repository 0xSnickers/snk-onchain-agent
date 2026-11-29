// Read-only probe of the already-running loopback companion. No env/RPC access.
import { mkdir, writeFile } from "node:fs/promises";
const root = new URL("../../", import.meta.url);
const base = "http://127.0.0.1:9010/api/v1";
async function call(path, body) {
  try {
    const response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(45000),
    });
    const envelope = await response.json();
    return {
      status: response.status,
      code: envelope.code,
      data: envelope.data,
    };
  } catch {
    return { status: null, code: "LOCAL_PROBE_FAILED", data: null };
  }
}
const cases = [
  {
    name: "bsc-cake",
    chain: "bsc",
    address: "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82",
    payAsset: "BNB",
    amount: "0.001",
  },
  {
    name: "bsc-usdt",
    chain: "bsc",
    address: "0x55d398326f99059ff775485246999027b3197955",
    payAsset: "BNB",
    amount: "0.001",
  },
  {
    name: "solana-usdc",
    chain: "solana",
    address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    payAsset: "SOL",
    amount: "0.01",
  },
];
const results = [];
for (const item of cases) {
  const token = await call(
    `/market/token?chain=${item.chain}&address=${item.address}`,
  );
  const quote = await call("/market/quote", {
    chain: item.chain,
    tokenAddress: item.address,
    payAsset: item.payAsset,
    amount: item.amount,
    slippage: "0.5",
  });
  results.push({
    name: item.name,
    chain: item.chain,
    token: {
      status: token.status,
      code: token.code,
      symbol: token.data?.symbol ?? null,
      decimals: token.data?.decimals ?? null,
      hasImageUrl: !!token.data?.imageUrl,
      sources: token.data?.sources ?? [],
    },
    quote: {
      status: quote.status,
      code: quote.code,
      success: quote.code === 0,
      source: quote.data?.source ?? null,
      outAmount: quote.data?.outAmount ?? null,
      minOutAmount: quote.data?.minOutAmount ?? null,
    },
  });
}
const invalid = [];
for (const address of [
  "0x123",
  "garbage",
  cases[2].address,
  "0x" + "0".repeat(40),
]) {
  const result = await call(`/market/token?chain=bsc&address=${address}`);
  invalid.push({
    case:
      address === "0x123"
        ? "short-hex"
        : address === "garbage"
          ? "garbage"
          : address === cases[2].address
            ? "cross-chain"
            : "not-token",
    status: result.status,
    code: result.code,
    dataIsNull: result.data === null,
  });
}
const health = await call("/health");
const report = {
  fetchedAt: new Date().toISOString(),
  readOnly: true,
  health: { status: health.status, code: health.code },
  results,
  invalid,
};
await mkdir(new URL("logs/", root), { recursive: true });
await writeFile(
  new URL("logs/server-real-swap-token-address-live.json", root),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    saved: "logs/server-real-swap-token-address-live.json",
    results: results.map((r) => ({
      name: r.name,
      tokenCode: r.token.code,
      quoteCode: r.quote.code,
    })),
  }),
);
