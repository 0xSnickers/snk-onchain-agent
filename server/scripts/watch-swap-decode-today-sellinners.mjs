import "reflect-metadata";
import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { NetworkService } = require("../dist/common/network.service");
const { WatchRpcProvider } = require("../dist/modules/watch/watch-rpc.provider");
const { solanaExecutions } = require("../dist/modules/watch/watch-solana-execution");
const SIG = "35bQBVtL5bujax1y8UVgoxadx7A2nEyH8Y3goZXjGnzzZ7WpFxgV1ki8m5AfDzeUQZzcsbxNAdGYYQUr6pM8QuqH";
function sanitize(value) {
  const rpc = process.env.SOLANA_RPC_URL || "";
  const raw = JSON.stringify(value);
  if (rpc && raw.includes(rpc)) throw new Error("refused");
  try { if (new URL(rpc).host && raw.includes(new URL(rpc).host)) throw new Error("refused"); } catch (e) { if (e.message==="refused") throw e; }
  return value;
}
function briefIx(i) {
  const info = i.parsed?.info || {};
  return {
    programId: i.programId,
    h: i.stackHeight ?? null,
    type: i.parsed?.type ?? null,
    src: info.source ?? null,
    dst: info.destination ?? info.newAccount ?? null,
    mint: info.mint ?? null,
    amt: info.amount ?? info.tokenAmount?.amount ?? null,
    lam: info.lamports ?? null,
    acct: info.account ?? null,
    own: info.owner ?? null,
    auth: info.authority ?? null,
  };
}
const network = new NetworkService();
const rpc = new WatchRpcProvider(network);
try {
  const genesis = await rpc.read("solana", "getGenesisHash", []);
  if (genesis !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d") throw new Error("chain");
  const tx = await rpc.read("solana", "getTransaction", [SIG, { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 1 }]);
  const out = {
    top: tx.transaction.message.instructions.map((i, n) => ({ n, ...briefIx(i) })),
    inner: (tx.meta.innerInstructions ?? []).map((g) => ({
      index: g.index,
      instructions: g.instructions.map((i, n) => ({ n, ...briefIx(i) })),
    })),
  };
  const executions = solanaExecutions(tx);
  const parents = [];
  if (executions) {
    for (const [i, ex] of executions) {
      for (const c of ex.children) {
        const b = briefIx(c);
        if (b.type === "transfer" || b.type === "transferChecked" || b.type === "closeAccount" || b.lam) {
          parents.push({ parent: i.programId, parentType: i.parsed?.type ?? null, child: b, committed: executions.get(c)?.committed });
        }
      }
    }
  }
  out.transferParents = parents;
  const payload = sanitize(out);
  await writeFile(new URL("../../logs/watch-swap-decode-today-sell-inners.json", import.meta.url), JSON.stringify(payload, null, 2) + "\n");
  console.log(JSON.stringify(payload, null, 2));
} finally {
  await network.onModuleDestroy?.();
}
