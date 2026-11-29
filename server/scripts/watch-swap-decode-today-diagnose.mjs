import "reflect-metadata";
import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { NetworkService } = require("../dist/common/network.service");
const { WatchRpcProvider } = require("../dist/modules/watch/watch-rpc.provider");
const { parseSolana } = require("../dist/modules/watch/watch-solana-parser");
const { solanaExecutions } = require("../dist/modules/watch/watch-solana-execution");
const {
  PUMP_BONDING,
  pumpfunData,
} = require("../dist/modules/watch/watch-pumpfun-swap");

const OWNER = "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6";
const WSOL = "So11111111111111111111111111111111111111112";
const JUP = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
const SYSTEM = "11111111111111111111111111111111";
const TOKEN = new Set([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
]);
const ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const FEE = "pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ";
const LAYOUTS = {
  b817ee6167c5d33d: { mode: "buy", v3: false },
  "07051dc4f5176550": { mode: "buy", v3: true },
  c2ab1c46684d5b2f: { mode: "exactQuote", v3: false },
  e1f7501ed5b38488: { mode: "exactQuote", v3: true },
  "5df6823ce7e940b2": { mode: "sell", v3: false },
  "1c92de7726c469d5": { mode: "sell", v3: true },
};
const SIGS = [
  ["jup", "21huGgZUZUghmX2uN6GNCfCZ9VQXoEfhRQNaoa1aukUFake6WzGnC2uyoWti28bR4jLpW6x5rdhbXGhvATNERQK9"],
  ["buy", "4BpW3adY6n7oYRiWSxepf27tpwVMffojjP53LLovAxdyzJ3k2PMjvutbjrGFKQK6ovQd2TZUfmRAdJU2QWCho5KH"],
  ["sell", "35bQBVtL5bujax1y8UVgoxadx7A2nEyH8Y3goZXjGnzzZ7WpFxgV1ki8m5AfDzeUQZzcsbxNAdGYYQUr6pM8QuqH"],
];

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

function keyShape(tx) {
  const keys = tx.transaction?.message?.accountKeys;
  const sample = keys?.[0];
  return {
    version: tx.version ?? tx.transaction?.message?.version ?? null,
    accountKeyCount: keys?.length ?? 0,
    accountKeySampleType: sample == null ? null : typeof sample === "string" ? "string" : Object.keys(sample).sort(),
    hasLoadedAddresses: Boolean(tx.meta?.loadedAddresses),
    loadedWritable: tx.meta?.loadedAddresses?.writable?.length ?? 0,
    loadedReadonly: tx.meta?.loadedAddresses?.readonly?.length ?? 0,
    hasPreBalances: Array.isArray(tx.meta?.preBalances),
    hasPostBalances: Array.isArray(tx.meta?.postBalances),
    logCount: tx.meta?.logMessages?.length ?? 0,
    innerGroups: tx.meta?.innerInstructions?.length ?? 0,
    topInstructions: tx.transaction?.message?.instructions?.length ?? 0,
    err: tx.meta?.err ?? null,
    fee: tx.meta?.fee ?? null,
    blockTime: tx.blockTime,
  };
}

function resolvedKeys(tx) {
  const keys = tx.transaction?.message?.accountKeys ?? [];
  const normalized = keys.map((k, i) =>
    typeof k === "string"
      ? { index: i, pubkey: k, signer: i === 0, source: "string" }
      : { index: i, pubkey: k.pubkey ?? k, signer: Boolean(k.signer), source: "object" },
  );
  return normalized;
}

function ownerLamports(tx) {
  const keys = resolvedKeys(tx);
  const idx = keys.findIndex((k) => k.pubkey === OWNER);
  if (idx < 0 || !tx.meta?.preBalances || !tx.meta?.postBalances) return { ownerIndex: idx };
  const pre = tx.meta.preBalances[idx];
  const post = tx.meta.postBalances[idx];
  return {
    ownerIndex: idx,
    ownerSigner: keys[idx]?.signer ?? null,
    preLamports: pre,
    postLamports: post,
    netLamports: post - pre,
    netSol: (post - pre) / 1e9,
    fee: tx.meta.fee,
    feePayer: keys[0]?.pubkey ?? null,
    feePayerIsOwner: keys[0]?.pubkey === OWNER,
  };
}

function tokenDeltas(tx) {
  const owned = new Map();
  for (const b of [...(tx.meta?.preTokenBalances ?? []), ...(tx.meta?.postTokenBalances ?? [])])
    if (b.owner) owned.set(b.accountIndex, b.owner);
  const balances = new Map();
  for (const [entries, sign] of [
    [tx.meta?.preTokenBalances ?? [], -1n],
    [tx.meta?.postTokenBalances ?? [], 1n],
  ]) {
    for (const b of entries) {
      if ((b.owner ?? owned.get(b.accountIndex)) !== OWNER) continue;
      const prev = balances.get(b.mint) ?? 0n;
      balances.set(b.mint, prev + sign * BigInt(b.uiTokenAmount.amount));
    }
  }
  return [...balances]
    .filter(([, raw]) => raw !== 0n)
    .map(([mint, raw]) => ({ mint, amountRaw: raw.toString() }));
}

function allInstructions(tx) {
  const top = tx.transaction.message.instructions.map((i, index) => ({
    where: "top",
    index,
    stackHeight: i.stackHeight ?? 1,
    programId: i.programId,
    accounts: i.accounts ?? null,
    data: i.data ?? null,
    parsedType: i.parsed?.type ?? null,
    parsedInfo: i.parsed?.info ?? null,
    program: i.program ?? null,
  }));
  const inner = [];
  for (const g of tx.meta?.innerInstructions ?? []) {
    g.instructions.forEach((i, index) => {
      inner.push({
        where: "inner",
        group: g.index,
        index,
        stackHeight: i.stackHeight ?? null,
        programId: i.programId,
        accounts: i.accounts ?? null,
        data: i.data ?? null,
        parsedType: i.parsed?.type ?? null,
        parsedInfo: i.parsed?.info ?? null,
        program: i.program ?? null,
      });
    });
  }
  return { top, inner };
}

function programMentions(tx) {
  const { top, inner } = allInstructions(tx);
  const counts = {};
  for (const i of [...top, ...inner]) {
    counts[i.programId] = (counts[i.programId] ?? 0) + 1;
  }
  const logs = (tx.meta?.logMessages ?? [])
    .filter((l) => l.includes("Instruction: ") || l.startsWith("Program log: Instruction"))
    .slice(0, 40);
  return { programCounts: counts, instructionLogs: logs };
}

function systemTransfers(tx) {
  const { top, inner } = allInstructions(tx);
  const rows = [];
  for (const i of [...top, ...inner]) {
    if (i.programId !== SYSTEM || i.parsedType !== "transfer") continue;
    const info = i.parsedInfo || {};
    const involves = info.source === OWNER || info.destination === OWNER;
    rows.push({
      where: i.where,
      group: i.group ?? null,
      index: i.index,
      stackHeight: i.stackHeight,
      source: info.source,
      destination: info.destination,
      lamports: info.lamports,
      sol: typeof info.lamports === "number" ? info.lamports / 1e9 : null,
      sourceIsOwner: info.source === OWNER,
      destIsOwner: info.destination === OWNER,
      countedByParser: involves && info.source !== info.destination,
      signedAmount: involves
        ? (info.source === OWNER ? -info.lamports : info.lamports)
        : 0,
    });
  }
  const counted = rows.filter((r) => r.countedByParser);
  return {
    allCount: rows.length,
    countedCount: counted.length,
    countedSumLamports: counted.reduce((s, r) => s + r.signedAmount, 0),
    countedSumSol: counted.reduce((s, r) => s + r.signedAmount, 0) / 1e9,
    transfers: rows,
  };
}

function closeAccounts(tx) {
  const { top, inner } = allInstructions(tx);
  const rows = [];
  for (const i of [...top, ...inner]) {
    if (!TOKEN.has(i.programId) || i.parsedType !== "closeAccount") continue;
    const info = i.parsedInfo || {};
    rows.push({
      where: i.where,
      group: i.group ?? null,
      index: i.index,
      stackHeight: i.stackHeight,
      account: info.account,
      destination: info.destination,
      owner: info.owner,
      destIsOwner: info.destination === OWNER,
      ownerIsWallet: info.owner === OWNER,
    });
  }
  return rows;
}

function initAccounts(tx) {
  const { top, inner } = allInstructions(tx);
  const types = new Set(["initializeAccount", "initializeAccount2", "initializeAccount3", "createIdempotent", "create"]);
  return [...top, ...inner]
    .filter((i) => types.has(i.parsedType) || i.programId === ATA)
    .map((i) => ({
      where: i.where,
      group: i.group ?? null,
      index: i.index,
      programId: i.programId,
      parsedType: i.parsedType,
      info: i.parsedInfo,
    }));
}

function tracePump(tx) {
  const reasons = [];
  if (tx.meta?.err !== null) {
    return { rejected: true, reasons: ["tx.err"], details: [] };
  }
  const keys = tx.transaction.message.accountKeys;
  const signerOk = keys?.some((k) => (typeof k === "string" ? false : k.pubkey === OWNER && k.signer));
  if (!signerOk) {
    reasons.push("owner_not_listed_as_signer_in_accountKeys");
  }
  const executions = solanaExecutions(tx);
  if (!executions) {
    reasons.push("solanaExecutions_returned_null");
    return { rejected: true, reasons, details: [], signerOk };
  }
  const details = [];
  let anyEligible = false;
  const accounts = new Map();
  const conflicts = new Set();
  function register(key, who, mint) {
    const old = accounts.get(key);
    if (old && (old.owner !== who || old.mint !== mint)) conflicts.add(key);
    accounts.set(key, { owner: who, mint });
  }
  for (const b of [...(tx.meta.preTokenBalances ?? []), ...(tx.meta.postTokenBalances ?? [])]) {
    const key = tx.transaction.message.accountKeys?.[b.accountIndex]?.pubkey;
    if (key && b.owner) register(key, b.owner, b.mint);
  }
  for (const [i, execution] of executions) {
    const info = i.parsed?.info;
    if (
      execution.committed &&
      TOKEN.has(i.programId) &&
      ["initializeAccount", "initializeAccount2", "initializeAccount3"].includes(i.parsed?.type ?? "") &&
      info?.account &&
      info.owner &&
      info.mint
    )
      register(info.account, info.owner, info.mint);
  }
  const events = parseSolana(tx, OWNER, "diag");
  let pumpIx = 0;
  for (const [i, execution] of executions) {
    if (i.programId !== PUMP_BONDING) continue;
    pumpIx++;
    const rec = { committed: execution.committed, accountCount: i.accounts?.length ?? 0 };
    if (!execution.committed) {
      rec.reject = "not_committed";
      details.push(rec);
      continue;
    }
    const bytes = pumpfunData(i.data);
    rec.dataLen58 = i.data?.length ?? 0;
    rec.bytesLen = bytes?.length ?? null;
    rec.tag = bytes ? bytes.subarray(0, 8).toString("hex") : null;
    if (!bytes || !i.accounts) {
      rec.reject = !bytes ? "pumpfunData_null_or_too_long" : "missing_accounts";
      details.push(rec);
      continue;
    }
    const a = i.accounts;
    const layout = LAYOUTS[rec.tag];
    rec.layout = layout ?? null;
    if (!layout) {
      rec.reject = "unknown_or_non_trade_discriminator";
      details.push(rec);
      continue;
    }
    const { mode, v3 } = layout;
    const buy = mode !== "sell";
    rec.expectedDataLen = buy ? 25 : 24;
    rec.partialFillByte = buy ? bytes[24] : null;
    if (bytes.length !== (buy ? 25 : 24) || (buy && bytes[24] !== 0)) {
      rec.reject =
        bytes.length !== (buy ? 25 : 24) ? `data_len_${bytes.length}` : "partial_fill_true";
      details.push(rec);
      continue;
    }
    const self = v3 ? 16 : buy ? 26 : 25;
    const system = v3 ? 14 : buy ? 24 : 23;
    const curve = v3 ? 5 : 10;
    const user = v3 ? 8 : 13;
    rec.slots = {
      self: a[self],
      system: a[system],
      user: a[user],
      curve: a[curve],
      baseMint: a[1],
      quoteMint: a[2],
      baseTokenProgram: a[3],
      quoteTokenProgram: a[4],
      ata: !v3 ? a[5] : undefined,
      fee: !v3 ? a[buy ? 23 : 22] : undefined,
      accountLen: a.length,
      needLen: self + 1,
    };
    rec.checks = {
      len: a.length >= self + 1,
      selfIsProgram: a[self] === PUMP_BONDING,
      systemOk: a[system] === SYSTEM,
      ataFeeOk: v3 || (a[5] === ATA && a[buy ? 23 : 22] === FEE),
      userIsOwner: a[user] === OWNER,
      curveNotOwner: a[curve] !== OWNER,
      distinctMints: a[1] !== a[2],
      tokenPrograms: TOKEN.has(a[3]) && TOKEN.has(a[4]),
    };
    if (
      a.length < self + 1 ||
      a[self] !== PUMP_BONDING ||
      a[system] !== SYSTEM ||
      (!v3 && (a[5] !== ATA || a[buy ? 23 : 22] !== FEE)) ||
      a[user] !== OWNER ||
      a[curve] === OWNER ||
      a[1] === a[2] ||
      !TOKEN.has(a[3]) ||
      !TOKEN.has(a[4])
    ) {
      rec.reject = "account_layout_mismatch";
      rec.failedChecks = Object.entries(rec.checks)
        .filter(([, v]) => !v)
        .map(([k]) => k);
      details.push(rec);
      continue;
    }
    const tokenAccounts = [a[curve + 1], a[curve + 2], a[user + 1], a[user + 2]];
    rec.tokenAccounts = tokenAccounts.map((key, n) => {
      const account = accounts.get(key);
      return {
        key,
        role: ["curveBase", "curveQuote", "userBase", "userQuote"][n],
        expectedOwner: n < 2 ? a[curve] : OWNER,
        expectedMint: a[1 + (n % 2)],
        found: account ?? null,
        conflict: conflicts.has(key),
        ok:
          !conflicts.has(key) &&
          account?.owner === (n < 2 ? a[curve] : OWNER) &&
          account.mint === a[1 + (n % 2)],
      };
    });
    if (new Set(tokenAccounts).size !== 4) {
      rec.reject = "token_accounts_not_distinct";
      details.push(rec);
      continue;
    }
    if (!rec.tokenAccounts.every((t) => t.ok)) {
      rec.reject = "token_account_ownership_or_mint_mismatch";
      rec.missing = rec.tokenAccounts.filter((t) => !t.ok);
      details.push(rec);
      continue;
    }
    const totals = [0n, 0n];
    let quoteFlow = 0n;
    const childLegs = [];
    for (const child of execution.children) {
      const childExec = executions.get(child);
      if (
        !childExec?.committed ||
        !["transfer", "transferChecked"].includes(child.parsed?.type ?? "")
      )
        continue;
      const info = child.parsed?.info;
      const raw = info?.tokenAmount?.amount ?? info?.amount;
      const row = {
        programId: child.programId,
        type: child.parsed?.type,
        source: info?.source,
        destination: info?.destination,
        mint: info?.mint ?? null,
        raw,
        used: false,
        side: null,
      };
      if (!info || !raw || !/^\d{1,20}$/.test(raw) || BigInt(raw) > 0xffffffffffffffffn) {
        row.skip = "bad_amount";
        childLegs.push(row);
        continue;
      }
      for (const side of [0, 1]) {
        if (child.programId !== a[3 + side] || (info.mint && info.mint !== a[1 + side])) continue;
        const incoming = side === 0 ? buy : !buy;
        const from = a[(incoming ? curve : user) + 1 + side];
        const to = a[(incoming ? user : curve) + 1 + side];
        if (info.source === from && info.destination === to) {
          totals[side] += BigInt(raw);
          row.used = true;
          row.side = side;
        }
        if (
          side === 1 &&
          info.source !== info.destination &&
          (buy ? info.source === a[user + 2] : info.destination === a[user + 2])
        ) {
          quoteFlow += BigInt(raw);
          row.quoteFlow = true;
        }
      }
      childLegs.push(row);
    }
    rec.totals = totals.map(String);
    rec.quoteFlow = quoteFlow.toString();
    rec.args = {
      first: bytes.readBigUInt64LE(8).toString(),
      second: bytes.readBigUInt64LE(16).toString(),
    };
    rec.childLegs = childLegs;
    rec.directChildren = execution.children.map((c) => ({
      programId: c.programId,
      type: c.parsed?.type ?? null,
      stackHeight: c.stackHeight ?? null,
    }));
    if (
      !bytes.readBigUInt64LE(8) ||
      totals.some((amount) => amount <= 0n) ||
      (mode === "buy" && (totals[0] !== bytes.readBigUInt64LE(8) || quoteFlow > bytes.readBigUInt64LE(16))) ||
      (mode === "exactQuote" &&
        (quoteFlow > bytes.readBigUInt64LE(8) || totals[0] < bytes.readBigUInt64LE(16))) ||
      (mode === "sell" &&
        (totals[0] !== bytes.readBigUInt64LE(8) || totals[1] < bytes.readBigUInt64LE(16)))
    ) {
      rec.reject = "amount_or_direct_cpi_legs_mismatch";
      details.push(rec);
      continue;
    }
    const directions = buy ? ["BUY", "SELL"] : ["SELL", "BUY"];
    rec.expectedDirections = directions;
    rec.matchingEvents = [0, 1].map((side) => {
      const matches = events.filter(
        (e) =>
          e.tokenAddress === a[1 + side] &&
          e.amountRaw &&
          (BigInt(e.amountRaw) > 0n ? "BUY" : "SELL") === directions[side],
      );
      return {
        mint: a[1 + side],
        needed: directions[side],
        isWsol: a[1 + side] === WSOL,
        matchingEventCount: matches.length,
        eventsForMint: events
          .filter((e) => e.tokenAddress === a[1 + side] || (a[1 + side] === WSOL && e.tokenAddress === "native"))
          .map((e) => ({
            tokenAddress: e.tokenAddress,
            amountRaw: e.amountRaw,
            direction: e.direction,
            source: e.source,
            logIndex: e.logIndex,
          })),
      };
    });
    const consistent = rec.matchingEvents.every((m) => m.matchingEventCount > 0);
    rec.consistent = consistent;
    if (!consistent) rec.reject = "dual_mint_consistent_failed";
    else {
      rec.reject = null;
      anyEligible = true;
    }
    details.push(rec);
  }
  if (!pumpIx) reasons.push("no_pump_bonding_execution");
  if (details.every((d) => d.reject)) reasons.push(...new Set(details.map((d) => d.reject).filter(Boolean)));
  return {
    rejected: !anyEligible,
    signerOk,
    executionCount: executions.size,
    pumpIx,
    reasons: reasons.length ? reasons : anyEligible ? ["would_upgrade"] : ["no_eligible_mint"],
    details,
    parsedEvents: events.map((e) => ({
      tokenAddress: e.tokenAddress,
      tokenSymbol: e.tokenSymbol,
      amountRaw: e.amountRaw,
      amountUi: e.amountUi,
      direction: e.direction,
      source: e.source,
      logIndex: e.logIndex,
    })),
  };
}

function jupSketch(tx) {
  const { top, inner } = allInstructions(tx);
  const jup = [...top, ...inner].filter((i) => i.programId === JUP);
  const logs = (tx.meta?.logMessages ?? []).filter(
    (l) => l.includes("JUP") || l.includes("Route") || l.includes("Instruction:"),
  );
  return {
    jupiterInstructionCount: jup.length,
    jupiter: jup.map((i) => ({
      where: i.where,
      group: i.group ?? null,
      index: i.index,
      stackHeight: i.stackHeight,
      accountCount: i.accounts?.length ?? 0,
      dataLen58: i.data?.length ?? 0,
      dataHead: i.data ? i.data.slice(0, 16) : null,
      tagHex: i.data ? (pumpfunData(i.data)?.subarray(0, 8).toString("hex") ?? null) : null,
    })),
    instructionLogs: logs.slice(0, 60),
    ownerTokenDeltas: tokenDeltas(tx),
    ownerNative: ownerLamports(tx),
  };
}

const network = new NetworkService();
const rpc = new WatchRpcProvider(network);
const out = { sampledAt: new Date().toISOString(), timezone: "Asia/Shanghai", txs: {} };
try {
  const genesis = await rpc.read("solana", "getGenesisHash", []);
  if (genesis !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d") throw new Error("chain");
  for (const [name, sig] of SIGS) {
    const tx = await rpc.read("solana", "getTransaction", [
      sig,
      { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 1 },
    ]);
    if (!tx) {
      out.txs[name] = { sig, missing: true };
      continue;
    }
    const entry = {
      sig,
      shape: keyShape(tx),
      ownerNative: ownerLamports(tx),
      ownerTokenDeltas: tokenDeltas(tx),
      programs: programMentions(tx),
      systemTransfers: systemTransfers(tx),
      closeAccounts: closeAccounts(tx),
      inits: initAccounts(tx),
      pumpTrace: name === "jup" ? null : tracePump(tx),
      jupSketch: name === "jup" ? jupSketch(tx) : null,
    };
    if (name === "jup") {
      entry.parsedEvents = parseSolana(tx, OWNER, sig).map((e) => ({
        tokenAddress: e.tokenAddress,
        tokenSymbol: e.tokenSymbol,
        amountRaw: e.amountRaw,
        amountUi: e.amountUi,
        direction: e.direction,
        source: e.source,
        logIndex: e.logIndex,
      }));
    }
    out.txs[name] = entry;
  }
} catch (error) {
  out.error =
    typeof error?.code === "string" && error.code.startsWith("WATCH_")
      ? error.code
      : error?.message === "chain"
        ? "WATCH_RPC_CHAIN_MISMATCH"
        : "LOCAL_DIAGNOSTIC_ERROR";
} finally {
  await network.onModuleDestroy?.();
  const payload = sanitize(out);
  await writeFile(new URL("../../logs/watch-swap-decode-today-diagnose.json", import.meta.url), JSON.stringify(payload, null, 2) + "\n");
  const brief = {};
  for (const [name, entry] of Object.entries(payload.txs || {})) {
    brief[name] = {
      missing: entry.missing ?? false,
      shape: entry.shape,
      ownerNative: entry.ownerNative,
      tokenDeltas: entry.ownerTokenDeltas,
      countedSol: entry.systemTransfers?.countedSumSol ?? null,
      countedLegs: entry.systemTransfers?.countedCount ?? null,
      closeAccounts: entry.closeAccounts?.length ?? 0,
      pumpReasons: entry.pumpTrace?.reasons ?? null,
      pumpRejects: entry.pumpTrace?.details?.map((d) => d.reject) ?? null,
      consistent: entry.pumpTrace?.details?.map((d) => d.consistent) ?? null,
      jupIxs: entry.jupSketch?.jupiter ?? null,
      parsed: entry.pumpTrace?.parsedEvents ?? entry.parsedEvents ?? null,
    };
  }
  console.log(JSON.stringify({ error: payload.error ?? null, brief }, null, 2));
}
