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

const walletId = "4b1ba225-2807-4410-a571-0aa33f253d18";
const PUMP = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
const TOKEN = new Set([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
]);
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
  mode: "BOUNDED_CACHED_PUMPFUN_BONDING_LAYOUT",
  programId: PUMP,
  transactionsRead: 0,
  calls: [],
  aggregates: {
    accountCounts: {},
    dataLengths: {},
    discriminators: {},
    ownerSigner: 0,
    ownerInAccounts: 0,
    tokenCpiUnderCall: {},
    logInstructions: {},
  },
  externalErrors: [],
  localErrors: [],
};

try {
  const database = new URL(process.env.DATABASE_URL);
  if (!["localhost", "127.0.0.1"].includes(database.hostname))
    throw new Error("local");
  const wallet = await db.watchedWallet.findUniqueOrThrow({ where: { id: walletId } });
  if (
    wallet.chain !== "solana" ||
    wallet.address !== "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6" ||
    wallet.label !== "Cooker.hl | 版本之子"
  )
    throw new Error("local");
  const owner = wallet.address;
  const genesis = await rpc.read("solana", "getGenesisHash", []);
  if (genesis !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d")
    throw { code: "WATCH_RPC_CHAIN_MISMATCH" };

  const transactions = await db.watchedWalletEvent.groupBy({
    by: ["txHash"],
    where: { walletId, chain: "solana" },
    _max: { blockTime: true },
    orderBy: { _max: { blockTime: "desc" } },
    take: 20,
  });

  for (const { txHash } of transactions) {
    const tx = await rpc.read("solana", "getTransaction", [
      txHash,
      { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 0 },
    ]);
    if (!tx) throw { code: "WATCH_RPC_DATA_UNAVAILABLE" };
    summary.transactionsRead++;
    const message = tx.transaction.message;
    const ownerSigner = message.accountKeys?.some((k) => k.pubkey === owner && k.signer) ?? false;
    const groups = tx.meta?.innerInstructions ?? [];
    const instructionNames = [];
    for (const line of tx.meta?.logMessages ?? []) {
      const m = line.match(/^Program log: Instruction: ([A-Za-z0-9_]+)$/);
      if (m) instructionNames.push(m[1]);
    }

    message.instructions.forEach((ix, index) => {
      const inner = groups.filter((g) => g.index === index).flatMap((g) => g.instructions);
      const sequence = [ix, ...inner];
      sequence.forEach((i) => {
        if (i.programId !== PUMP) return;
        const height = i === ix ? 1 : i.stackHeight;
        let children = [];
        if (i === ix) children = inner;
        const innerIndex = inner.indexOf(i);
        if (innerIndex >= 0) {
          const h = i.stackHeight ?? 2;
          children = [];
          for (let k = innerIndex + 1; k < inner.length; k++) {
            if ((inner[k].stackHeight ?? 0) <= h) break;
            if ((inner[k].stackHeight ?? 0) === h + 1) children.push(inner[k]);
          }
        } else {
          children = inner.filter((c) => (c.stackHeight ?? 2) === 2);
        }
        const bytes = dataBytes(i.data);
        const disc = bytes && bytes.length >= 8 ? bytes.subarray(0, 8).toString("hex") : null;
        const args = [];
        if (bytes && bytes.length >= 16) {
          // dump u64s after disc, as strings
          for (let off = 8; off + 8 <= bytes.length; off += 8) {
            args.push(bytes.readBigUInt64LE(off).toString());
          }
          if (bytes.length % 8 !== 0) args.push({ trailingBytes: bytes.length % 8, last: bytes.subarray(bytes.length - (bytes.length % 8)).toString("hex") });
        }
        const accounts = i.accounts ?? [];
        const ownerSlots = accounts
          .map((a, idx) => (a === owner ? idx : -1))
          .filter((idx) => idx >= 0);
        const tokenCpis = children
          .filter((c) => TOKEN.has(c.programId) && ["transfer", "transferChecked"].includes(c.parsed?.type ?? ""))
          .map((c) => {
            const info = c.parsed.info;
            const amt = info.tokenAmount?.amount ?? info.amount;
            return {
              type: c.parsed.type,
              mint: info.mint ?? null,
              sourceIsOwner: info.source === owner || info.authority === owner,
              destIsOwner: info.destination === owner,
              authorityIsOwner: info.authority === owner,
              hasAmount: Boolean(amt && /^\d+$/.test(amt)),
              // do not include actual amounts or pubkeys except mint presence
            };
          });

        const row = {
          height,
          accountCount: accounts.length,
          dataLength: bytes?.length ?? null,
          discriminator: disc,
          argU64Count: Array.isArray(args) ? args.filter((a) => typeof a === "string").length : 0,
          ownerSigner,
          ownerSlots,
          childTokenCpis: tokenCpis.length,
          tokenCpiPattern: tokenCpis,
          nearbyLogs: instructionNames,
        };
        summary.calls.push(row);
        const agg = summary.aggregates;
        agg.accountCounts[accounts.length] = (agg.accountCounts[accounts.length] ?? 0) + 1;
        agg.dataLengths[bytes?.length ?? "none"] = (agg.dataLengths[bytes?.length ?? "none"] ?? 0) + 1;
        if (disc) agg.discriminators[disc] = (agg.discriminators[disc] ?? 0) + 1;
        if (ownerSigner) agg.ownerSigner++;
        if (ownerSlots.length) agg.ownerInAccounts++;
        const key = `n=${tokenCpis.length}`;
        agg.tokenCpiUnderCall[key] = (agg.tokenCpiUnderCall[key] ?? 0) + 1;
        for (const name of instructionNames) {
          agg.logInstructions[name] = (agg.logInstructions[name] ?? 0) + 1;
        }
      });
    });
  }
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
    new URL("../../logs/server-watch-swap-pumpfun-layout.json", import.meta.url),
    JSON.stringify(summary, null, 2) + "\n",
  );
  const discs = {};
  for (const c of summary.calls) {
    const k = `${c.discriminator}|len=${c.dataLength}|accounts=${c.accountCount}|height=${c.height}|ownerSlots=${c.ownerSlots.join(",")}|cpi=${c.childTokenCpis}`;
    discs[k] = (discs[k] ?? 0) + 1;
  }
  console.log(JSON.stringify({
    transactionsRead: summary.transactionsRead,
    callCount: summary.calls.length,
    aggregates: summary.aggregates,
    patterns: discs,
    sampleCalls: summary.calls.slice(0, 4),
    errors: [...summary.externalErrors, ...summary.localErrors],
  }, null, 2));
}
