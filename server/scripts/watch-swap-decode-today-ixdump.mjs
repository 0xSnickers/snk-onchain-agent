import "reflect-metadata";
import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { NetworkService } = require("../dist/common/network.service");
const { WatchRpcProvider } = require("../dist/modules/watch/watch-rpc.provider");
const { solanaExecutions } = require("../dist/modules/watch/watch-solana-execution");
const { PUMP_BONDING, pumpfunData } = require("../dist/modules/watch/watch-pumpfun-swap");

const OWNER = "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6";
const SIGS = {
  buy: "4BpW3adY6n7oYRiWSxepf27tpwVMffojjP53LLovAxdyzJ3k2PMjvutbjrGFKQK6ovQd2TZUfmRAdJU2QWCho5KH",
  sell: "35bQBVtL5bujax1y8UVgoxadx7A2nEyH8Y3goZXjGnzzZ7WpFxgV1ki8m5AfDzeUQZzcsbxNAdGYYQUr6pM8QuqH",
  jup: "21huGgZUZUghmX2uN6GNCfCZ9VQXoEfhRQNaoa1aukUFake6WzGnC2uyoWti28bR4jLpW6x5rdhbXGhvATNERQK9",
};
const JUP = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
const ORCA = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";

function sanitize(value) {
  const rpc = process.env.SOLANA_RPC_URL || "";
  const raw = JSON.stringify(value);
  if (rpc && raw.includes(rpc)) throw new Error("refused to persist rpc url");
  try {
    const u = new URL(rpc);
    if (u.host && raw.includes(u.host)) throw new Error("refused to persist rpc host");
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("refused")) throw e;
  }
  return value;
}

function summarizeIx(i) {
  return {
    programId: i.programId,
    stackHeight: i.stackHeight ?? null,
    accounts: i.accounts ?? null,
    dataLen: i.data?.length ?? 0,
    dataHead: i.data ? i.data.slice(0, 24) : null,
    tag: i.data && i.data.length <= 256 ? pumpfunData(i.data)?.subarray(0, 8).toString("hex") ?? null : "too_long",
    bytesLen: i.data && i.data.length <= 256 ? pumpfunData(i.data)?.length ?? null : null,
    parsedType: i.parsed?.type ?? null,
    info: i.parsed?.info
      ? {
          source: i.parsed.info.source,
          destination: i.parsed.info.destination,
          lamports: i.parsed.info.lamports,
          account: i.parsed.info.account,
          owner: i.parsed.info.owner,
          mint: i.parsed.info.mint,
          amount: i.parsed.info.amount ?? i.parsed.info.tokenAmount?.amount,
          authority: i.parsed.info.authority,
        }
      : null,
  };
}

function ownerBalances(tx) {
  const keys = (tx.transaction.message.accountKeys ?? []).map((k, i) => ({
    i,
    pubkey: k.pubkey ?? k,
    signer: Boolean(k.signer),
    writable: k.writable,
    pre: tx.meta.preBalances?.[i],
    post: tx.meta.postBalances?.[i],
    net: (tx.meta.postBalances?.[i] ?? 0) - (tx.meta.preBalances?.[i] ?? 0),
  }));
  return {
    fee: tx.meta.fee,
    owner: keys.find((k) => k.pubkey === OWNER),
    changed: keys
      .filter((k) => k.net)
      .map((k) => ({
        i: k.i,
        pubkey: k.pubkey,
        net: k.net,
        netSol: k.net / 1e9,
        pre: k.pre,
        post: k.post,
        signer: k.signer,
      })),
  };
}

function pumpTree(tx) {
  const executions = solanaExecutions(tx);
  if (!executions) return { executions: null };
  const trees = [];
  for (const [i, ex] of executions) {
    if (i.programId !== PUMP_BONDING) continue;
    const bytes = i.data && i.data.length <= 256 ? pumpfunData(i.data) : null;
    const a = i.accounts ?? [];
    trees.push({
      committed: ex.committed,
      tag: bytes?.subarray(0, 8).toString("hex") ?? null,
      bytesLen: bytes?.length ?? null,
      accounts: a.map((key, n) => ({ n, key })),
      slots: a.length
        ? {
            baseMint: a[1],
            quoteMint: a[2],
            curve: a[5],
            curveBase: a[6],
            curveQuote: a[7],
            user: a[8],
            userBase: a[9],
            userQuote: a[10],
          }
        : null,
      children: walk(ex, executions, 0),
    });
  }
  return { executionCount: executions.size, trees };
}

function walk(ex, executions, depth) {
  return ex.children.map((c) => {
    const child = executions.get(c);
    return {
      depth: depth + 1,
      ...summarizeIx(c),
      committed: child?.committed ?? null,
      children: child ? walk(child, executions, depth + 1) : [],
    };
  });
}

function jupTree(tx) {
  const executions = solanaExecutions(tx);
  if (!executions) return { executions: null };
  const trees = [];
  const hops = [];
  for (const [i, ex] of executions) {
    if (i.programId === JUP) {
      trees.push({
        committed: ex.committed,
        ...summarizeIx(i),
        children: walk(ex, executions, 0),
      });
    }
    if (i.programId === ORCA || (i.programId && /whirl/i.test(i.programId))) {
      hops.push({ committed: ex.committed, ...summarizeIx(i) });
    }
  }
  const tokenXfers = [];
  for (const [i, ex] of executions) {
    if (!["transfer", "transferChecked"].includes(i.parsed?.type ?? "")) continue;
    const info = i.parsed.info;
    tokenXfers.push({
      committed: ex.committed,
      programId: i.programId,
      type: i.parsed.type,
      source: info.source,
      destination: info.destination,
      authority: info.authority,
      mint: info.mint,
      amount: info.amount ?? info.tokenAmount?.amount,
      involvesOwnerAuth: info.authority === OWNER,
    });
  }
  return { executionCount: executions.size, trees, orcaOrHops: hops, tokenXfers, logs: (tx.meta.logMessages ?? []).filter((l) => /Instruction:|Program return:|Swap/.test(l)) };
}

const network = new NetworkService();
const rpc = new WatchRpcProvider(network);
const out = { sampledAt: new Date().toISOString() };
try {
  const genesis = await rpc.read("solana", "getGenesisHash", []);
  if (genesis !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d") throw new Error("chain");
  for (const [name, sig] of Object.entries(SIGS)) {
    const tx = await rpc.read("solana", "getTransaction", [
      sig,
      { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 1 },
    ]);
    const top = tx.transaction.message.instructions.map((i, index) => ({ index, ...summarizeIx(i) }));
    const inner = (tx.meta.innerInstructions ?? []).map((g) => ({
      index: g.index,
      instructions: g.instructions.map((i, n) => ({ n, ...summarizeIx(i) })),
    }));
    out[name] = {
      sig,
      lamports: ownerBalances(tx),
      top,
      pump: name === "jup" ? null : pumpTree(tx),
      jup: name === "jup" ? jupTree(tx) : null,
      // keep inner only for jup size control? include token/system inner for pump too via tree
    };
    if (name === "jup") {
      out[name].inner = inner;
    }
  }
} catch (error) {
  out.error = typeof error?.code === "string" && error.code.startsWith("WATCH_") ? error.code : "LOCAL_DIAGNOSTIC_ERROR";
} finally {
  await network.onModuleDestroy?.();
  const payload = sanitize(out);
  await writeFile(new URL("../../logs/watch-swap-decode-today-ixdump.json", import.meta.url), JSON.stringify(payload, null, 2) + "\n");
  const brief = {};
  for (const name of ["buy", "sell", "jup"]) {
    const t = payload[name];
    if (!t) continue;
    brief[name] = {
      error: payload.error ?? null,
      ownerLamports: t.lamports?.owner,
      changedCount: t.lamports?.changed?.length,
      pumpTrees: t.pump?.trees?.map((tr) => ({
        tag: tr.tag,
        committed: tr.committed,
        slots: tr.slots,
        childSummary: flatten(tr.children).map((c) => ({
          depth: c.depth,
          programId: c.programId,
          type: c.parsedType,
          src: c.info?.source,
          dst: c.info?.destination,
          mint: c.info?.mint,
          amount: c.info?.amount,
          lamports: c.info?.lamports,
          committed: c.committed,
        })),
      })),
      jupTrees: t.jup?.trees?.map((tr) => ({
        tag: tr.tag,
        committed: tr.committed,
        accountCount: tr.accounts?.length,
        bytesLen: tr.bytesLen,
        childSummary: flatten(tr.children).map((c) => ({
          depth: c.depth,
          programId: c.programId,
          type: c.parsedType,
          src: c.info?.source,
          dst: c.info?.destination,
          mint: c.info?.mint,
          amount: c.info?.amount,
          lamports: c.info?.lamports,
          committed: c.committed,
        })),
      })),
    };
  }
  console.log(JSON.stringify(brief, null, 2));
}
function flatten(nodes, acc = []) {
  for (const n of nodes) {
    acc.push(n);
    if (n.children?.length) flatten(n.children, acc);
  }
  return acc;
}
