import "reflect-metadata";
import "dotenv/config";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
const require = createRequire(import.meta.url);
const { NetworkService } = require("../dist/common/network.service");
const {
  WatchRpcProvider,
} = require("../dist/modules/watch/watch-rpc.provider");
const { parseSolana } = require("../dist/modules/watch/watch-solana-parser");
const {
  upgradeWatchSwaps,
} = require("../dist/modules/watch/watch-swap-upgrade");
const { PUMP_AMM } = require("../dist/modules/watch/watch-solana-swap");
const {
  PUMP_BONDING,
  pumpfunData,
} = require("../dist/modules/watch/watch-pumpfun-swap");
const leftover = process.argv.includes("--leftover");
const requiredSignatures = [
  "21huGgZUZUghmX2uN6GNCfCZ9VQXoEfhRQNaoa1aukUFake6WzGnC2uyoWti28bR4jLpW6x5rdhbXGhvATNERQK9",
  "4BpW3adY6n7oYRiWSxepf27tpwVMffojjP53LLovAxdyzJ3k2PMjvutbjrGFKQK6ovQd2TZUfmRAdJU2QWCho5KH",
  "35bQBVtL5bujax1y8UVgoxadx7A2nEyH8Y3goZXjGnzzZ7WpFxgV1ki8m5AfDzeUQZzcsbxNAdGYYQUr6pM8QuqH",
];
// Explicit one-shot repair of ALL cached Solana transactions of this existing
// wallet, including the three fixture signatures (never only the latest 10/20). No discovery, insertion, scheduler/cursor/lease change, or wallet mutation.
const walletId = "4b1ba225-2807-4410-a571-0aa33f253d18";
const network = new NetworkService(),
  rpc = new WatchRpcProvider(network),
  db = new PrismaClient();
const summary = {
  sampledAt: new Date().toISOString(),
  mode: "ALL_CACHED_SOLANA_REDECODE",
  requiredTransactionsRead: [],
  protectedWalletUnchanged: false,
  cursorUnchanged: false,
  historicalIdentityAndAmountsUnchanged: false,
  changedEvents: [],
  transactionsRead: 0,
  transactionsWithPumpInvocation: 0,
  transactionsWithBondingBuySell: 0,
  transactionsWithFeeDistribution: 0,
  invocationCounts: {
    pumpSwap: 0,
    bondingBuySell: 0,
    distributeFeeToHolders: 0,
    otherBonding: 0,
  },
  verifiedLegs: 0,
  upgradedEvents: 0,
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
  const baseline = JSON.parse(
    JSON.stringify({
      wallet,
      job: await db.watchCollectionJob.findUnique({
        where: { walletId },
        select: { walletId: true, cursor: true },
      }),
      events: await db.watchedWalletEvent.findMany({
        where: { walletId, chain: "solana" },
        orderBy: { id: "asc" },
      }),
    }),
  );
  const genesis = await rpc.read("solana", "getGenesisHash", []);
  if (genesis !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d")
    throw { code: "WATCH_RPC_CHAIN_MISMATCH" };
  const transactions = await db.watchedWalletEvent.groupBy({
    by: ["txHash"],
    where: { walletId, chain: "solana" },
    _max: { blockTime: true },
    orderBy: { _max: { blockTime: "desc" } },
  });
  if (
    !requiredSignatures.every((sig) =>
      transactions.some((t) => t.txHash === sig),
    )
  )
    throw new Error("local");
  for (const { txHash } of transactions) {
    try {
      const tx = await rpc.read("solana", "getTransaction", [
        txHash,
        {
          encoding: "jsonParsed",
          commitment: "finalized",
          maxSupportedTransactionVersion: 1,
        },
      ]);
      if (!tx) throw { code: "WATCH_RPC_DATA_UNAVAILABLE" };
      const events = parseSolana(tx, wallet.address, txHash);
      summary.transactionsRead++;
      if (requiredSignatures.includes(txHash))
        summary.requiredTransactionsRead.push(txHash);
      const instructions = [
        ...tx.transaction.message.instructions,
        ...(tx.meta?.innerInstructions ?? []).flatMap((g) => g.instructions),
      ];
      if (instructions.some((i) => i.programId === PUMP_AMM))
        summary.transactionsWithPumpInvocation++;
      let bondingBuySell = false,
        feeDistribution = false;
      for (const i of instructions) {
        if (i.programId === PUMP_AMM) summary.invocationCounts.pumpSwap++;
        if (i.programId !== PUMP_BONDING) continue;
        const tag = pumpfunData(i.data)?.subarray(0, 8).toString("hex");
        // Official pump.json buy/sell discriminators; classification still requires
        // the parser's successful signer/layout/CPI proof, not just these mentions.
        if (
          [
            "66063d1201daebea",
            "38fc74089edfcd5f",
            "b817ee6167c5d33d",
            "07051dc4f5176550",
            "c2ab1c46684d5b2f",
            "e1f7501ed5b38488",
            "33e685a4017f83ad",
            "5df6823ce7e940b2",
            "1c92de7726c469d5",
          ].includes(tag)
        ) {
          bondingBuySell = true;
          summary.invocationCounts.bondingBuySell++;
        } else if (tag === "623691610246ad2b") {
          feeDistribution = true;
          summary.invocationCounts.distributeFeeToHolders++;
        } else summary.invocationCounts.otherBonding++;
      }
      if (bondingBuySell) summary.transactionsWithBondingBuySell++;
      if (feeDistribution) summary.transactionsWithFeeDistribution++;
      summary.verifiedLegs += events.filter((e) =>
        ["BUY", "SELL"].includes(e.direction),
      ).length;
      summary.upgradedEvents += await db.$transaction((tx) =>
        upgradeWatchSwaps(tx, walletId, "solana", events),
      );
    } catch (error) {
      const code =
        typeof error?.code === "string" &&
        /^WATCH_RPC_[A-Z_]+$/.test(error.code)
          ? error.code
          : null;
      (code ? summary.externalErrors : summary.localErrors).push({
        txHash,
        code: code ?? "WATCH_LOCAL_REDECODE_ERROR",
      });
      process.exitCode = 1;
    }
  }
  const afterWallet = await db.watchedWallet.findUniqueOrThrow({
    where: { id: walletId },
  });
  summary.protectedWalletUnchanged =
    JSON.stringify(afterWallet) === JSON.stringify(baseline.wallet);
  const job = await db.watchCollectionJob.findUnique({
    where: { walletId },
    select: { walletId: true, cursor: true },
  });
  summary.cursorUnchanged =
    JSON.stringify(job) === JSON.stringify(baseline.job);
  const after = await db.watchedWalletEvent.findMany({
    where: { walletId, chain: "solana" },
    orderBy: { id: "asc" },
  });
  summary.historicalIdentityAndAmountsUnchanged = baseline.events.every(
    (old) => {
      const row = after.find((e) => e.id === old.id);
      if (!row) return false;
      const { direction: oldDirection, source: oldSource, ...identity } = old;
      const { direction, source, ...rest } = JSON.parse(JSON.stringify(row));
      if (direction !== oldDirection || source !== oldSource)
        summary.changedEvents.push({
          txHash: old.txHash,
          logIndex: old.logIndex,
          tokenAddress: old.tokenAddress,
          amountRaw: old.amountRaw,
          before: { direction: oldDirection, source: oldSource },
          after: { direction, source },
        });
      return JSON.stringify(identity) === JSON.stringify(rest);
    },
  );
  if (
    !summary.protectedWalletUnchanged ||
    !summary.historicalIdentityAndAmountsUnchanged
  )
    throw new Error("local");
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
    new URL(
      leftover
        ? "../../logs/server-watch-swap-decode-leftover-backfill.json"
        : "../../logs/watch-swap-decode-today-backfill.json",
      import.meta.url,
    ),
    JSON.stringify(summary, null, 2) + "\n",
  );
  console.log(JSON.stringify(summary));
}
