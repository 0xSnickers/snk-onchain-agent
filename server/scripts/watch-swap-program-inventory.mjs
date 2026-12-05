import "reflect-metadata";
import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { NetworkService } = require("../dist/common/network.service");
const {
  WatchRpcProvider,
} = require("../dist/modules/watch/watch-rpc.provider");

// Bounded, read-only inventory of program ids in already-cached Solana events.
// No wallet mutation, no hash list, no RPC URL in output.
const walletId = "4b1ba225-2807-4410-a571-0aa33f253d18";
const known = {
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap AMM",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": "Pump.fun bonding curve",
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: "Jupiter v6",
  JUP4Fb2cqiRUcaTHdrPC8h2gNsA2ETXiPDD33WcGuJB: "Jupiter v4",
  JUP2jxvXaqu7NQY1GmNF4m1vodw12LVXYxbFL3uJvUZ: "Jupiter v2",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium AMM v4",
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium CLMM",
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: "Raydium CPMM",
  LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj: "Raydium LaunchLab",
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca Whirlpool",
  "9W959DqEETiGZocYWCQPaJ6sBmUzgfxXfqGeTEdp3aQP": "Orca Token Swap v2",
  DjVE6JNiYqPL2QXyCUUh8rNjHrbz9hXHNYt99MQ59qw1: "Orca Token Swap v1",
  LBUZKhRxPF3XUpBCjp4YzTKgLssJqTDFJMakrZwE2vJ: "Meteora DLMM",
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: "Meteora DAMM v1 / Pools",
  cpamdpZCGKUy5JxQXB4dcpGUSKRf7GaUyd5ot7dAkc: "Meteora DAMM v2 / CP-AMM",
  dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4Ac8mSLc: "Meteora DBC",
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: "SPL Token",
  TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: "Token-2022",
  "11111111111111111111111111111111": "System Program",
  ComputeBudget111111111111111111111111111111: "Compute Budget",
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: "Associated Token",
  MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: "Memo",
  memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo: "Memo v1",
};
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function dataBytes(data) {
  if (!data || data.length > 200) return null;
  let n = 0n;
  for (const c of data) {
    const digit = BASE58.indexOf(c);
    if (digit < 0) return null;
    n = n * 58n + BigInt(digit);
  }
  const hex = n.toString(16).padStart(Math.ceil(n.toString(16).length / 2) * 2, "0");
  return Buffer.concat([
    Buffer.alloc(data.match(/^1*/)?.[0].length ?? 0),
    n ? Buffer.from(hex, "hex") : Buffer.alloc(0),
  ]);
}

const network = new NetworkService();
const rpc = new WatchRpcProvider(network);
const db = new PrismaClient();
const summary = {
  sampledAt: new Date().toISOString(),
  mode: "BOUNDED_CACHED_SOLANA_PROGRAM_INVENTORY",
  transactionLimit: 20,
  transactionsRead: 0,
  eventCountInWindow: 0,
  programs: [],
  instructionLogs: {},
  externalErrors: [],
  localErrors: [],
};

try {
  const database = new URL(process.env.DATABASE_URL);
  if (!["localhost", "127.0.0.1"].includes(database.hostname))
    throw new Error("local");
  const wallet = await db.watchedWallet.findUniqueOrThrow({
    where: { id: walletId },
  });
  if (
    wallet.chain !== "solana" ||
    wallet.address !== "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6" ||
    wallet.label !== "Cooker.hl | 版本之子"
  )
    throw new Error("local");
  const genesis = await rpc.read("solana", "getGenesisHash", []);
  if (genesis !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d")
    throw { code: "WATCH_RPC_CHAIN_MISMATCH" };

  const totalEvents = await db.watchedWalletEvent.count({
    where: { walletId, chain: "solana" },
  });
  const directionGroups = await db.watchedWalletEvent.groupBy({
    by: ["direction", "source"],
    where: { walletId, chain: "solana" },
    _count: true,
  });
  summary.dbTotals = {
    events: totalEvents,
    byDirectionAndSource: directionGroups.map((g) => ({
      direction: g.direction,
      source: g.source,
      count: g._count,
    })),
  };

  const transactions = await db.watchedWalletEvent.groupBy({
    by: ["txHash"],
    where: { walletId, chain: "solana" },
    _max: { blockTime: true },
    _count: true,
    orderBy: { _max: { blockTime: "desc" } },
    take: 20,
  });
  summary.eventCountInWindow = transactions.reduce((n, t) => n + t._count, 0);

  const programs = new Map();
  function bump(programId, field, extra) {
    const row = programs.get(programId) ?? {
      programId,
      label: known[programId] ?? null,
      txs: 0,
      topLevel: 0,
      inner: 0,
      parsedTypes: {},
      discriminators: {},
    };
    row[field] += 1;
    if (extra?.parsedType) {
      row.parsedTypes[extra.parsedType] =
        (row.parsedTypes[extra.parsedType] ?? 0) + 1;
    }
    if (extra?.disc) {
      row.discriminators[extra.disc] =
        (row.discriminators[extra.disc] ?? 0) + 1;
    }
    programs.set(programId, row);
  }

  for (const { txHash } of transactions) {
    const tx = await rpc.read("solana", "getTransaction", [
      txHash,
      {
        encoding: "jsonParsed",
        commitment: "finalized",
        maxSupportedTransactionVersion: 0,
      },
    ]);
    if (!tx) throw { code: "WATCH_RPC_DATA_UNAVAILABLE" };
    summary.transactionsRead++;
    const seen = new Set();
    const top = tx.transaction.message.instructions ?? [];
    const inner = (tx.meta?.innerInstructions ?? []).flatMap((g) => g.instructions);
    for (const [list, field] of [
      [top, "topLevel"],
      [inner, "inner"],
    ]) {
      for (const i of list) {
        const programId = i.programId;
        if (!programId) continue;
        if (!seen.has(programId)) {
          seen.add(programId);
          bump(programId, "txs");
        }
        const bytes = dataBytes(i.data);
        const disc = bytes && bytes.length >= 8 ? bytes.subarray(0, 8).toString("hex") : null;
        bump(programId, field, {
          parsedType: i.parsed?.type,
          disc,
        });
      }
    }
    for (const line of tx.meta?.logMessages ?? []) {
      const m = line.match(/^Program log: Instruction: ([A-Za-z0-9_]+)$/);
      if (m) {
        summary.instructionLogs[m[1]] =
          (summary.instructionLogs[m[1]] ?? 0) + 1;
      }
    }
  }
  summary.programs = [...programs.values()].sort((a, b) => b.txs - a.txs);
} catch (error) {
  const code =
    typeof error?.code === "string" && /^WATCH_RPC_[A-Z_]+$/.test(error.code)
      ? error.code
      : null;
  (code ? summary.externalErrors : summary.localErrors).push(
    code ?? "WATCH_STORAGE_OR_PROTECTED_RECORD_ERROR",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
  await network.onModuleDestroy();
  await writeFile(
    new URL("../../logs/server-watch-swap-program-inventory.json", import.meta.url),
    JSON.stringify(summary, null, 2) + "\n",
  );
  // Print only sanitized JSON already written (no URLs/secrets in this object).
  console.log(JSON.stringify({
    transactionsRead: summary.transactionsRead,
    eventCountInWindow: summary.eventCountInWindow,
    dbTotals: summary.dbTotals,
    programCount: summary.programs.length,
    labeled: summary.programs.filter((p) => p.label).map((p) => ({
      label: p.label,
      txs: p.txs,
      topLevel: p.topLevel,
      inner: p.inner,
    })),
    unlabeledDexLike: summary.programs
      .filter((p) => !p.label && (p.topLevel + p.inner) > 0)
      .map((p) => ({
        programId: p.programId,
        txs: p.txs,
        topLevel: p.topLevel,
        inner: p.inner,
        discriminators: p.discriminators,
      })),
    instructionLogs: summary.instructionLogs,
    errors: [...summary.externalErrors, ...summary.localErrors],
  }, null, 2));
}
