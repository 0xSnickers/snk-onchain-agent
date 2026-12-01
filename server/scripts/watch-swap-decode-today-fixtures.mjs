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
const signatures = {
  jupiter:
    "21huGgZUZUghmX2uN6GNCfCZ9VQXoEfhRQNaoa1aukUFake6WzGnC2uyoWti28bR4jLpW6x5rdhbXGhvATNERQK9",
  buy: "4BpW3adY6n7oYRiWSxepf27tpwVMffojjP53LLovAxdyzJ3k2PMjvutbjrGFKQK6ovQd2TZUfmRAdJU2QWCho5KH",
  sell: "35bQBVtL5bujax1y8UVgoxadx7A2nEyH8Y3goZXjGnzzZ7WpFxgV1ki8m5AfDzeUQZzcsbxNAdGYYQUr6pM8QuqH",
};
const network = new NetworkService(),
  rpc = new WatchRpcProvider(network);
const db = new PrismaClient();
const walletId = "4b1ba225-2807-4410-a571-0aa33f253d18";
function instruction(i) {
  // Public chain fields only. Retain all account references and trace order;
  // opaque non-decoder instruction data and application log text are unnecessary.
  return {
    programId: i.programId,
    stackHeight: i.stackHeight,
    accounts: i.accounts,
    parsed: i.parsed,
    data: [
      "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P",
      "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
    ].includes(i.programId)
      ? i.data
      : undefined,
  };
}
try {
  if (
    (await rpc.read("solana", "getGenesisHash", [])) !==
    "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"
  )
    throw new Error();
  const wallet = await db.watchedWallet.findUniqueOrThrow({
    where: { id: walletId },
  });
  if (
    wallet.address !== "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6" ||
    wallet.label !== "Cooker.hl | 版本之子" ||
    wallet.chain !== "solana"
  )
    throw new Error();
  await writeFile(
    new URL("../../logs/watch-swap-decode-today-before.json", import.meta.url),
    JSON.stringify(
      {
        wallet,
        job: await db.watchCollectionJob.findUnique({
          where: { walletId },
          select: { walletId: true, cursor: true },
        }),
        events: await db.watchedWalletEvent.findMany({
          where: { walletId, chain: "solana" },
          orderBy: { id: "asc" },
        }),
      },
      null,
      2,
    ) + "\n",
  );
  for (const [name, signature] of Object.entries(signatures)) {
    const tx = await rpc.read("solana", "getTransaction", [
      signature,
      {
        encoding: "jsonParsed",
        commitment: "finalized",
        maxSupportedTransactionVersion: 1,
      },
    ]);
    if (!tx?.meta) throw new Error();
    const fixture = {
      signature,
      tx: {
        blockTime: tx.blockTime,
        transaction: {
          message: {
            accountKeys: tx.transaction.message.accountKeys,
            instructions: tx.transaction.message.instructions.map(instruction),
          },
        },
        meta: {
          err: tx.meta.err,
          preBalances: tx.meta.preBalances,
          postBalances: tx.meta.postBalances,
          preTokenBalances: tx.meta.preTokenBalances,
          postTokenBalances: tx.meta.postTokenBalances,
          logMessages: tx.meta.logMessages.filter((l) =>
            /^Program [1-9A-HJ-NP-Za-km-z]+ (invoke \[\d+\]|success|failed:.*)$/.test(
              l,
            ),
          ),
          innerInstructions: tx.meta.innerInstructions.map((g) => ({
            index: g.index,
            instructions: g.instructions.map(instruction),
          })),
        },
      },
    };
    await writeFile(
      new URL(`../test/fixtures/watch-today-${name}.json`, import.meta.url),
      JSON.stringify(fixture, null, 2) + "\n",
    );
  }
  console.log(
    "Saved three public-chain fixtures and protected-record baseline",
  );
} catch {
  console.error("WATCH_FIXTURE_CAPTURE_FAILED");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
  await network.onModuleDestroy();
}
