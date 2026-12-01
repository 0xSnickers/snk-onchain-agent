import type { Prisma } from "@prisma/client";
import { WatchDayEvm } from "../src/modules/watch/watch-day-evm";
import { WatchEvmAdapter } from "../src/modules/watch/watch-evm.adapter";
import { collectEvmAlchemyRange } from "../src/modules/watch/watch-evm-alchemy";
import { BSC_WBNB } from "../src/modules/watch/watch-evm-dex-swap";
import { WatchHistoricalPriceProvider } from "../src/modules/watch/watch-historical-price.provider";
import { WatchRpcProvider } from "../src/modules/watch/watch-rpc.provider";
import { watchDayWindow } from "../src/modules/watch/watch-day-window";
import type { NetworkService } from "../src/common/network.service";

const OWNER = "0xfb4e4fa492217d8401aa9e893c78707b61923953";
const ROUTER = "0x1de460f363af910f51726def188f9004276bf4bc";
const TOKEN = "0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777";
const FEE_WALLET = "0x13920f0000000000000000000000000000000001";
const V2_SWAP =
  "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822";
const V3_SWAP =
  "0x19b47279256b2a23a1665c810c8d55a1758940ee09377d4f8d26497a3577dc83";
const WBNB_DEPOSIT =
  "0xe1fffcc4923d04b559f4d29a8bfc6cda04eb5b0d3c460751c2402c5c5cc9109c";

const TX_BUY = "0x" + "1".repeat(64);
const TX_SELL_TAX = "0x" + "2".repeat(64);
const TX_WRAP = "0x" + "3".repeat(64);
const TX_AIRDROP = "0x" + "4".repeat(64);
const TX_FAILED = "0x" + "5".repeat(64);

describe("BSC Alchemy transfer collection with generic swap isolation", () => {
  it("preserves net transfers without trusting topic-only receipts for direction or valuation", async () => {
    const outTransfers = [
      // BUY: 0.1 BNB out
      {
        blockNum: "0x64",
        uniqueId: `${TX_BUY}:external`,
        hash: TX_BUY,
        from: OWNER,
        to: ROUTER,
        asset: "BNB",
        category: "external",
        rawContract: {
          value: "0x16345785d8a0000",
          address: null,
          decimal: "0x12",
        },
        metadata: { blockTimestamp: "2026-11-27T17:30:00.000Z" },
      },
      // SELL with 1% tax split across 2 ERC-20 transfers: 990 + 10 = 1000 tokens out
      {
        blockNum: "0x65",
        uniqueId: `${TX_SELL_TAX}:log:10`,
        hash: TX_SELL_TAX,
        from: OWNER,
        to: ROUTER,
        asset: "Member",
        category: "erc20",
        rawContract: {
          value: "0x" + (990n * 10n ** 18n).toString(16),
          address: TOKEN,
          decimal: "0x12",
        },
        metadata: { blockTimestamp: "2026-11-27T17:31:00.000Z" },
      },
      {
        blockNum: "0x65",
        uniqueId: `${TX_SELL_TAX}:log:11`,
        hash: TX_SELL_TAX,
        from: OWNER,
        to: FEE_WALLET,
        asset: "Member",
        category: "erc20",
        rawContract: {
          value: "0x" + (10n * 10n ** 18n).toString(16),
          address: TOKEN,
          decimal: "0x12",
        },
        metadata: { blockTimestamp: "2026-11-27T17:31:00.000Z" },
      },
      // Pure wrap: 1 BNB out
      {
        blockNum: "0x66",
        uniqueId: `${TX_WRAP}:external`,
        hash: TX_WRAP,
        from: OWNER,
        to: BSC_WBNB,
        asset: "BNB",
        category: "external",
        rawContract: {
          value: "0xde0b6b3a7640000",
          address: null,
          decimal: "0x12",
        },
        metadata: { blockTimestamp: "2026-11-27T17:32:00.000Z" },
      },
      // Failed swap tx
      {
        blockNum: "0x68",
        uniqueId: `${TX_FAILED}:external`,
        hash: TX_FAILED,
        from: OWNER,
        to: ROUTER,
        asset: "BNB",
        category: "external",
        rawContract: {
          value: "0x16345785d8a0000",
          address: null,
          decimal: "0x12",
        },
        metadata: { blockTimestamp: "2026-11-27T17:34:00.000Z" },
      },
    ];

    const inTransfers = [
      // BUY: 2000 Member in
      {
        blockNum: "0x64",
        uniqueId: `${TX_BUY}:log:45`,
        hash: TX_BUY,
        from: ROUTER,
        to: OWNER,
        asset: "Member",
        category: "erc20",
        rawContract: {
          value: "0x6c6b935b8bbd400000",
          address: TOKEN,
          decimal: "0x12",
        },
        metadata: { blockTimestamp: "2026-11-27T17:30:00.000Z" },
      },
      // SELL: 0.2 BNB internal payout
      {
        blockNum: "0x65",
        uniqueId: `${TX_SELL_TAX}:internal:0_6`,
        hash: TX_SELL_TAX,
        from: ROUTER,
        to: OWNER,
        asset: "BNB",
        category: "internal",
        rawContract: {
          value: "0x2c68af0bb140000",
          address: null,
          decimal: "0x12",
        },
        metadata: { blockTimestamp: "2026-11-27T17:31:00.000Z" },
      },
      // Pure wrap: 1 WBNB in
      {
        blockNum: "0x66",
        uniqueId: `${TX_WRAP}:log:1`,
        hash: TX_WRAP,
        from: BSC_WBNB,
        to: OWNER,
        asset: "WBNB",
        category: "erc20",
        rawContract: {
          value: "0xde0b6b3a7640000",
          address: BSC_WBNB,
          decimal: "0x12",
        },
        metadata: { blockTimestamp: "2026-11-27T17:32:00.000Z" },
      },
      // Airdrop: 5 tokens in, nothing out
      {
        blockNum: "0x67",
        uniqueId: `${TX_AIRDROP}:log:2`,
        hash: TX_AIRDROP,
        from: FEE_WALLET,
        to: OWNER,
        asset: "Member",
        category: "erc20",
        rawContract: {
          value: "0x4563918244f40000",
          address: TOKEN,
          decimal: "0x12",
        },
        metadata: { blockTimestamp: "2026-11-27T17:33:00.000Z" },
      },
      // Failed tx incoming
      {
        blockNum: "0x68",
        uniqueId: `${TX_FAILED}:log:3`,
        hash: TX_FAILED,
        from: ROUTER,
        to: OWNER,
        asset: "Member",
        category: "erc20",
        rawContract: {
          value: "0x4563918244f40000",
          address: TOKEN,
          decimal: "0x12",
        },
        metadata: { blockTimestamp: "2026-11-27T17:34:00.000Z" },
      },
    ];

    const receipts: Record<string, unknown> = {
      [TX_BUY]: {
        status: "0x1",
        transactionHash: TX_BUY,
        logs: [{ topics: [V3_SWAP] }],
      },
      [TX_SELL_TAX]: {
        status: "0x1",
        transactionHash: TX_SELL_TAX,
        logs: [{ topics: [V2_SWAP] }],
      },
      [TX_WRAP]: {
        status: "0x1",
        transactionHash: TX_WRAP,
        logs: [{ topics: [WBNB_DEPOSIT] }],
      },
      [TX_FAILED]: {
        status: "0x0",
        transactionHash: TX_FAILED,
        logs: [{ topics: [V2_SWAP] }],
      },
    };

    const read = jest.fn(
      async (_c: string, method: string, params: unknown[]) => {
        if (method === "alchemy_getAssetTransfers") {
          const p = params[0] as { fromAddress?: string; toAddress?: string };
          return { transfers: p.fromAddress ? outTransfers : inTransfers };
        }
        throw new Error(`unexpected ${method}`);
      },
    );
    const readBatch = jest.fn(
      async (_c: string, calls: { method: string; params: unknown[] }[]) =>
        calls.map((c) => receipts[c.params[0] as string] ?? null),
    );
    const rpc = { read, readBatch } as unknown as WatchRpcProvider;

    const { events, truncated } = await collectEvmAlchemyRange(
      rpc,
      OWNER,
      100n,
      110n,
    );
    expect(truncated).toBe(false);

    // Opposing net flows and a topic-only receipt do not prove a wallet swap.
    const buyToken = events.find(
      (e) => e.txHash === TX_BUY && e.tokenAddress === TOKEN,
    );
    const buyNative = events.find(
      (e) => e.txHash === TX_BUY && e.tokenAddress === "native",
    );
    expect(buyToken).toMatchObject({
      direction: "TRANSFER",
      source: "BSC_RPC_ERC20_TRANSFER",
      amountUi: "2000.000000000000000000",
    });
    expect(buyNative).toMatchObject({
      direction: "TRANSFER",
      source: "BSC_RPC_NATIVE_TRANSFER",
      amountUi: "-0.100000000000000000",
    });

    // Tax-token SELL aggregated: 990 + 10 = 1000 Member for 0.2 BNB
    const sellToken = events.find(
      (e) => e.txHash === TX_SELL_TAX && e.tokenAddress === TOKEN,
    );
    expect(sellToken).toMatchObject({
      direction: "TRANSFER",
      source: "BSC_RPC_ERC20_TRANSFER",
      amountUi: "-1000.000000000000000000",
    });

    // Pure wrap, airdrop, and failed tx stay TRANSFER
    for (const h of [TX_WRAP, TX_AIRDROP, TX_FAILED]) {
      const txEvents = events.filter((e) => e.txHash === h);
      expect(txEvents.length).toBeGreaterThan(0);
      expect(txEvents.every((e) => e.direction === "TRANSFER")).toBe(true);
    }

    expect(readBatch).not.toHaveBeenCalled();
    for (const event of events) {
      expect(event.direction).toBe("TRANSFER");
      expect(event.tradeId).toBeUndefined();
      expect(event.tradeAmountUi).toBeUndefined();
      expect(event.quoteAmountUi).toBeUndefined();
    }

    // No historical trade valuation can be inferred from these transfers.
    const klineJson = jest
      .fn()
      .mockResolvedValue([
        [1795799400000, "650", "655", "648", "652.50", "1000"],
      ]);
    const priceProvider = new WatchHistoricalPriceProvider({
      json: klineJson,
    } as unknown as NetworkService);
    await priceProvider.enrich("bsc", events);
    expect(buyToken?.valueUsd).toBeNull();
    expect(sellToken?.valueUsd).toBeNull();
    expect(klineJson).not.toHaveBeenCalled();
  });

  it("leaves Four.meme topic-only flows and intermediate dust as TRANSFER", async () => {
    const FOUR_V2_BUY =
      "0x7db52723a3b2cdd6164364b3b766e65e540d7be48ffa89582956d8eaebe62942";
    const DUST_TOKEN = "0x4902c5ebc598265ed2212b559b042de8a5eeec3f";
    const TX_FOUR = "0x" + "6".repeat(64);
    const read = jest.fn(
      async (_c: string, method: string, params: unknown[]) => {
        if (method === "alchemy_getAssetTransfers") {
          const p = params[0] as { fromAddress?: string };
          return {
            transfers: p.fromAddress
              ? [
                  {
                    blockNum: "0x69",
                    uniqueId: `${TX_FOUR}:external`,
                    hash: TX_FOUR,
                    from: OWNER,
                    to: ROUTER,
                    asset: "BNB",
                    category: "external",
                    rawContract: {
                      value: "0x16345785d8a0000",
                      address: null,
                      decimal: "0x12",
                    },
                    metadata: { blockTimestamp: "2026-11-27T17:35:00.000Z" },
                  },
                ]
              : [
                  {
                    blockNum: "0x69",
                    uniqueId: `${TX_FOUR}:log:1`,
                    hash: TX_FOUR,
                    from: ROUTER,
                    to: OWNER,
                    asset: "bIPO",
                    category: "erc20",
                    rawContract: {
                      value: "0x" + (5000n * 10n ** 18n).toString(16),
                      address: TOKEN,
                      decimal: "0x12",
                    },
                    metadata: { blockTimestamp: "2026-11-27T17:35:00.000Z" },
                  },
                  {
                    blockNum: "0x69",
                    uniqueId: `${TX_FOUR}:log:2`,
                    hash: TX_FOUR,
                    from: ROUTER,
                    to: OWNER,
                    asset: "BNCB",
                    category: "erc20",
                    rawContract: {
                      value: "0xa1", // 161 wei router rounding dust
                      address: DUST_TOKEN,
                      decimal: "0x12",
                    },
                    metadata: { blockTimestamp: "2026-11-27T17:35:00.000Z" },
                  },
                ],
          };
        }
        throw new Error(`unexpected ${method}`);
      },
    );
    const readBatch = jest.fn(async () => [
      {
        status: "0x1",
        transactionHash: TX_FOUR,
        logs: [{ topics: [FOUR_V2_BUY] }],
      },
    ]);
    const rpc = { read, readBatch } as unknown as WatchRpcProvider;
    const { events } = await collectEvmAlchemyRange(rpc, OWNER, 100n, 110n);
    expect(events.find((e) => e.tokenAddress === TOKEN)).toMatchObject({
      direction: "TRANSFER",
      source: "BSC_RPC_ERC20_TRANSFER",
    });
    expect(events.find((e) => e.tokenAddress === DUST_TOKEN)?.direction).toBe(
      "TRANSFER",
    );
    expect(events.every((e) => !e.tradeId && !e.quoteAmountUi)).toBe(true);
    expect(readBatch).not.toHaveBeenCalled();
  });

  it("completes a full BSC day in one tick via WatchDayEvm when Alchemy is enabled", async () => {
    const { from, to } = watchDayWindow("2026-11-27");
    const fromSec = Math.floor(from.getTime() / 1000);
    const blockTime = (h: number) => fromSec - 4000 * 100 + h * 4000;

    const read = jest.fn(
      async (_c: string, method: string, params: unknown[]) => {
        if (method === "eth_chainId") return "0x38";
        if (method === "eth_blockNumber") return "0x" + (200).toString(16);
        if (method === "eth_getBlockByNumber") {
          const h = parseInt(params[0] as string, 16);
          return {
            timestamp: "0x" + blockTime(h).toString(16),
            hash: `0x${h}`,
          };
        }
        if (method === "alchemy_getAssetTransfers") {
          const p = params[0] as { fromAddress?: string };
          return {
            transfers: p.fromAddress
              ? [
                  {
                    blockNum: "0x65",
                    uniqueId: `${TX_BUY}:external`,
                    hash: TX_BUY,
                    from: OWNER,
                    to: ROUTER,
                    asset: "BNB",
                    category: "external",
                    rawContract: {
                      value: "0x16345785d8a0000",
                      address: null,
                      decimal: "0x12",
                    },
                    metadata: {
                      blockTimestamp: new Date(
                        (fromSec + 60) * 1000,
                      ).toISOString(),
                    },
                  },
                ]
              : [
                  {
                    blockNum: "0x65",
                    uniqueId: `${TX_BUY}:log:9`,
                    hash: TX_BUY,
                    from: ROUTER,
                    to: OWNER,
                    asset: "Member",
                    category: "erc20",
                    rawContract: {
                      value: "0x6c6b935b8bbd400000",
                      address: TOKEN,
                      decimal: "0x12",
                    },
                    metadata: {
                      blockTimestamp: new Date(
                        (fromSec + 60) * 1000,
                      ).toISOString(),
                    },
                  },
                ],
          };
        }
        throw new Error(`unexpected ${method}`);
      },
    );
    const readBatch = jest.fn(async () => [
      { status: "0x1", transactionHash: TX_BUY, logs: [{ topics: [V2_SWAP] }] },
    ]);
    const rpc = {
      read,
      readBatch,
      supportsAlchemy: () => true,
    } as unknown as WatchRpcProvider;

    const dayEvm = new WatchDayEvm(rpc, new WatchEvmAdapter(rpc));
    const step = await dayEvm.collect(OWNER, from, to, {} as Prisma.JsonValue);
    expect(step.complete).toBe(true);
    expect(step.events).toHaveLength(2);
    expect(step.events.every((e) => e.direction === "TRANSFER")).toBe(true);
    expect(readBatch).not.toHaveBeenCalled();
  });
});
