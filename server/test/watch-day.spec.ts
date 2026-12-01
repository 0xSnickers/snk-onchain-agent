import type { Prisma } from "@prisma/client";
import { WatchDayEvm } from "../src/modules/watch/watch-day-evm";
import { WatchDaySolana } from "../src/modules/watch/watch-day-solana";
import { WatchDayService } from "../src/modules/watch/watch-day.service";
import { watchDayWindow } from "../src/modules/watch/watch-day-window";
import { WatchEvmAdapter } from "../src/modules/watch/watch-evm.adapter";
import { WatchRpcProvider } from "../src/modules/watch/watch-rpc.provider";
import { WatchSolanaAdapter } from "../src/modules/watch/watch-solana.adapter";
import { WatchTokenMetadataProvider } from "../src/modules/watch/watch-token-metadata.provider";
import { WatchDayRepository } from "../src/modules/watch/watch-day.repository";
import { upgradeWatchSwaps } from "../src/modules/watch/watch-swap-upgrade";
import type { SolanaTransaction } from "../src/modules/watch/watch-solana-types";
import { todayFixture, todayMint, todayOwner } from "./watch-today.fixture";

const GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const sig = (n: number) =>
  `${"1".repeat(62)}${B58[Math.floor(n / 58) % 58]}${B58[n % 58]}`;

function transferTx(blockTime: number, amount = "100"): SolanaTransaction {
  return {
    blockTime,
    meta: {
      err: null,
      preTokenBalances: [
        {
          accountIndex: 1,
          mint: "DustMint11111111111111111111111111111111111",
          owner: todayOwner,
          uiTokenAmount: { amount: "0", decimals: 6 },
        },
      ],
      postTokenBalances: [
        {
          accountIndex: 1,
          mint: "DustMint11111111111111111111111111111111111",
          owner: todayOwner,
          uiTokenAmount: { amount, decimals: 6 },
        },
      ],
    },
    transaction: { message: { instructions: [] } },
  };
}

describe("watch day window and backfill", () => {
  it("computes Asia/Shanghai day boundaries and rejects invalid dates", () => {
    const win = watchDayWindow("2026-11-27");
    expect(win.from.toISOString()).toBe("2026-11-26T16:00:00.000Z");
    expect(win.to.toISOString()).toBe("2026-11-27T16:00:00.000Z");
    expect(watchDayWindow("2024-02-29").from.toISOString()).toBe(
      "2024-02-28T16:00:00.000Z",
    );
    for (const bad of [
      "",
      "2026-02-29",
      "2026-11-31",
      "2026-11-2",
      "1969-12-31",
      "2026-11-27T00:00:00Z",
    ]) {
      expect(() => watchDayWindow(bad)).toThrow("Invalid Asia/Shanghai date");
    }
  });

  it("backfills beyond latest 10 Solana signatures to recover earlier verified BUY/SELL without touching incremental cursor", async () => {
    const { from, to } = watchDayWindow("2026-11-27");
    const buy = todayFixture("buy");
    const buyTime = buy.tx.blockTime!;
    const entries: {
      signature: string;
      err: unknown;
      blockTime: number;
      tx: SolanaTransaction | null;
    }[] = [];
    // 22 newer dust transfers on 2026-11-27 (beyond the 10-sig incremental bootstrap)
    for (let i = 0; i < 22; i++) {
      const t = Math.floor(to.getTime() / 1000) - 60 - i * 60;
      entries.push({ signature: sig(i), err: null, blockTime: t, tx: transferTx(t) });
    }
    // Signature #23 is a verified Pump BUY earlier on 2026-11-27
    entries.push({ signature: buy.signature, err: null, blockTime: buyTime, tx: buy.tx });
    // Signature #24 is strictly before 2026-11-27 00:00 Asia/Shanghai (2026-11-26T15:59:59Z)
    const prevDayTime = Math.floor(from.getTime() / 1000) - 1;
    entries.push({
      signature: sig(99),
      err: null,
      blockTime: prevDayTime,
      tx: transferTx(prevDayTime),
    });

    const read = jest.fn(async (_chain: string, method: string, params: unknown[]) => {
      if (method === "getGenesisHash") return GENESIS;
      if (method === "getSlot") return 300000000;
      if (method === "getBlockTime") return Math.floor(to.getTime() / 1000) - 10;
      if (method === "getSignaturesForAddress") {
        const opts = (params[1] ?? {}) as { limit: number; before?: string; until?: string };
        const start = opts.before
          ? entries.findIndex((e) => e.signature === opts.before) + 1
          : 0;
        const end = opts.until
          ? entries.findIndex((e) => e.signature === opts.until)
          : entries.length;
        const slice = entries.slice(start, end < 0 ? entries.length : end);
        return slice.slice(0, opts.limit).map(({ signature, err, blockTime }) => ({
          signature,
          err,
          blockTime,
        }));
      }
      if (method === "getTransaction") {
        return entries.find((e) => e.signature === params[0])?.tx ?? null;
      }
      throw new Error(`unexpected ${method}`);
    });
    const rpc = { read } as unknown as WatchRpcProvider;

    // 1. Incremental bootstrap only sees the latest 10 signatures and misses the earlier swap.
    const incremental = new WatchSolanaAdapter(rpc);
    const incResult = await incremental.collect(todayOwner, {});
    expect(incResult.events.some((e) => e.direction === "BUY")).toBe(false);
    expect(incResult.cursor).toEqual({ head: sig(0) });

    // 2. Day backfill pages past 10 and 20 signatures, recovers the verified BUY/SELL, and stops at prevDayTime.
    const daySolana = new WatchDaySolana(rpc);
    let cursor: Prisma.JsonValue = {};
    let pages = 0;
    let complete = false;
    const allEvents = [];
    while (!complete && pages < 5) {
      const step = await daySolana.collect(todayOwner, from, to, cursor);
      pages += 1;
      complete = step.complete;
      cursor = step.cursor as Prisma.JsonValue;
      allEvents.push(...step.events);
    }
    expect(pages).toBe(3);
    expect(complete).toBe(true);
    expect(cursor).toEqual({ head: sig(0) });
    expect(allEvents.some((e) => e.txHash === sig(99))).toBe(false);
    const buyLeg = allEvents.find(
      (e) => e.txHash === buy.signature && e.tokenAddress === todayMint,
    );
    expect(buyLeg).toMatchObject({
      direction: "BUY",
      source: "SOLANA_RPC_PUMPFUN_BONDING_SWAP",
      quoteTokenAddress: "native",
    });
    // Incremental cursor remains completely separate and untouched.
    expect(incResult.cursor).toEqual({ head: sig(0) });
  });

  it("never advances day cursor when getTransaction returns null and preserves verified swaps on replay", async () => {
    const { from, to } = watchDayWindow("2026-11-27");
    const t = Math.floor(from.getTime() / 1000) + 120;
    const read = jest.fn(async (_chain: string, method: string) => {
      if (method === "getGenesisHash") return GENESIS;
      if (method === "getSlot") return 300000000;
      if (method === "getBlockTime") return t + 10;
      if (method === "getSignaturesForAddress")
        return [{ signature: sig(1), err: null, blockTime: t }];
      if (method === "getTransaction") return null;
      throw new Error(`unexpected ${method}`);
    });
    const daySolana = new WatchDaySolana({ read } as unknown as WatchRpcProvider);
    const jobs = {
      claim: jest.fn().mockResolvedValue({
        walletId: "w1",
        date: "2026-11-27",
        fromTime: from,
        toTime: to,
        cursor: {},
        attempts: 0,
        leaseToken: "lease-1",
        wallet: { chain: "solana", address: todayOwner },
      }),
      complete: jest.fn(),
      fail: jest.fn(),
    };
    const service = new WatchDayService(
      jobs as unknown as WatchDayRepository,
      daySolana,
      {} as WatchDayEvm,
      { enrich: jest.fn() } as unknown as WatchTokenMetadataProvider,
    );
    await service.tick();
    expect(jobs.complete).not.toHaveBeenCalled();
    expect(jobs.fail).toHaveBeenCalledWith(
      expect.objectContaining({ walletId: "w1" }),
      "WATCH_RPC_DATA_UNAVAILABLE",
    );

    // Verified BUY/SELL cannot be downgraded when a plain TRANSFER event is replayed
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const tx = { watchedWalletEvent: { updateMany } } as unknown as Prisma.TransactionClient;
    const downgraded = await upgradeWatchSwaps(tx, "w1", "solana", [
      {
        txHash: sig(1),
        logIndex: `token:${todayMint}`,
        blockTime: new Date(t * 1000),
        direction: "TRANSFER",
        tokenAddress: todayMint,
        tokenSymbol: null,
        tokenName: null,
        imageUrl: null,
        amountRaw: "100",
        amountUi: "0.0001",
        valueUsd: null,
        counterparty: null,
        source: "SOLANA_RPC_TOKEN_BALANCE_DELTA",
      },
    ]);
    expect(downgraded).toBe(0);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("pages BSC day range in bounded 10-block chunks without full-chain scan", async () => {
    const { from, to } = watchDayWindow("2026-11-27");
    const fromSec = Math.floor(from.getTime() / 1000);
    const toSec = Math.floor(to.getTime() / 1000);
    const address = "0x" + "1".repeat(40);
    // Block h has timestamp (fromSec - 100 + h * 4000) so blocks 100..121 cover [from, to)
    const blockTime = (h: number) => fromSec - 4000 * 100 + h * 4000;
    const read = jest.fn(async (_chain: string, method: string, params: unknown[]) => {
      if (method === "eth_chainId") return "0x38";
      if (method === "eth_blockNumber") return "0x" + (200).toString(16);
      if (method === "eth_getBlockByNumber") {
        const h = parseInt(params[0] as string, 16);
        return { timestamp: "0x" + blockTime(h).toString(16), hash: `0x${h}` };
      }
      throw new Error(`unexpected ${method}`);
    });
    const collectRange = jest.fn().mockResolvedValue([
      {
        txHash: "0x" + "a".repeat(64),
        logIndex: "log:1",
        blockTime: new Date((fromSec + 10) * 1000),
        direction: "TRANSFER",
        tokenAddress: "0x" + "2".repeat(40),
        tokenSymbol: null,
        tokenName: null,
        imageUrl: null,
        amountRaw: "10",
        amountUi: null,
        valueUsd: null,
        counterparty: "0x" + "3".repeat(40),
        source: "BSC_RPC_ERC20_TRANSFER",
      },
      {
        txHash: "0x" + "b".repeat(64),
        logIndex: "log:2",
        blockTime: new Date((toSec + 10) * 1000),
        direction: "TRANSFER",
        tokenAddress: "0x" + "2".repeat(40),
        tokenSymbol: null,
        tokenName: null,
        imageUrl: null,
        amountRaw: "10",
        amountUi: null,
        valueUsd: null,
        counterparty: "0x" + "3".repeat(40),
        source: "BSC_RPC_ERC20_TRANSFER",
      },
    ]);
    const dayEvm = new WatchDayEvm(
      { read } as unknown as WatchRpcProvider,
      { collectRange } as unknown as WatchEvmAdapter,
    );
    const step1 = await dayEvm.collect(address, from, to, {});
    expect(step1.complete).toBe(false);
    expect(collectRange).toHaveBeenCalledWith(address, 100n, 109n);
    // Out-of-window event (>= to) is filtered out
    expect(step1.events).toHaveLength(1);
    const step2 = await dayEvm.collect(address, from, to, step1.cursor as Prisma.JsonValue);
    expect(step2.complete).toBe(false);
    expect(collectRange).toHaveBeenLastCalledWith(address, 110n, 119n);
    const step3 = await dayEvm.collect(address, from, to, step2.cursor as Prisma.JsonValue);
    expect(step3.complete).toBe(true);
    expect(collectRange).toHaveBeenLastCalledWith(address, 120n, 121n);
  });
});
