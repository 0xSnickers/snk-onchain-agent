import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { setupApp } from "../src/common/setup-app";
import { PrismaService } from "../src/prisma/prisma.service";
import { WatchModule } from "../src/modules/watch/watch.module";
import { WatchActivityRepository } from "../src/modules/watch/watch-activity.repository";
import { WatchDayRepository } from "../src/modules/watch/watch-day.repository";
import { WatchRpcProvider } from "../src/modules/watch/watch-rpc.provider";
import { WatchStreamBus } from "../src/modules/watch/watch-stream.bus";
import type { CollectedEvent } from "../src/modules/watch/watch-adapter";
import type { WatchStreamUpdate } from "../../packages/contracts/src/watch";

describe("WatchStreamBus & SSE /api/v1/watch/stream", () => {
  it("filters by chain and excludes isolated BSC trades while retaining strict V2 trades", () => {
    const bus = new WatchStreamBus();
    const bscUpdates: WatchStreamUpdate[] = [];
    const solUpdates: WatchStreamUpdate[] = [];
    const offBsc = bus.subscribe("bsc", (u) => bscUpdates.push(u));
    const offSol = bus.subscribe("solana", (u) => solUpdates.push(u));

    const events: CollectedEvent[] = [
      {
        txHash: "0x1",
        logIndex: "native",
        blockTime: new Date("2026-11-28T02:00:00Z"),
        direction: "SELL",
        tokenAddress: "native",
        tokenSymbol: "BNB",
        amountRaw: "-100",
        tradeId: "bsc-dex:0",
        tradeAmountUi: "0.1",
        quoteTokenAddress: "0xtoken",
        quoteTokenSymbol: "Member",
        quoteAmountUi: "1000",
        priceQuote: "10000",
        valueUsd: "55.2",
        source: "BSC_RPC_DEX_SWAP",
      },
      {
        txHash: "0x1",
        logIndex: "token:0xtoken",
        blockTime: new Date("2026-11-28T02:00:00Z"),
        direction: "BUY",
        tokenAddress: "0xtoken",
        tokenSymbol: "Member",
        amountRaw: "1000",
        tradeId: "bsc-dex:0",
        tradeAmountUi: "1000",
        quoteTokenAddress: "native",
        quoteTokenSymbol: "BNB",
        quoteAmountUi: "0.1",
        priceQuote: "0.0001",
        valueUsd: "55.2",
        source: "BSC_RPC_DEX_SWAP",
      },
    ];

    bus.publishBatch("bsc", "w-1", events, 2, "2026-11-28");
    expect(solUpdates).toHaveLength(0);
    expect(bscUpdates).toHaveLength(1);
    expect(bscUpdates[0]).toMatchObject({
      chain: "bsc",
      walletId: "w-1",
      date: "2026-11-28",
      insertedCount: 2,
      tradeCount: 0,
      latestTrade: null,
    });

    bus.publishBatch(
      "bsc",
      "w-1",
      events.map((event) => ({
        ...event,
        source: "BSC_RPC_PANCAKE_V2_SWAP",
      })),
      2,
      "2026-11-28",
    );
    expect(solUpdates).toHaveLength(0);
    expect(bscUpdates).toHaveLength(2);
    expect(bscUpdates[1]).toMatchObject({
      tradeCount: 1,
      latestTrade: {
        direction: "BUY",
        tokenSymbol: "Member",
        valueUsd: "55.2",
        quoteTokenSymbol: "BNB",
      },
    });
    offBsc();
    offSol();
  });

  it("streams connected and activity SSE frames over HTTP and rejects invalid chain", async () => {
    const bus = new WatchStreamBus();
    const module = await Test.createTestingModule({ imports: [WatchModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(WatchActivityRepository)
      .useValue({ wallets: jest.fn(), wallet: jest.fn(), events: jest.fn() })
      .overrideProvider(WatchDayRepository)
      .useValue({ ensure: jest.fn() })
      .overrideProvider(WatchRpcProvider)
      .useValue({ configuration: jest.fn().mockReturnValue(null) })
      .overrideProvider(WatchStreamBus)
      .useValue(bus)
      .compile();
    const app: INestApplication = module.createNestApplication();
    setupApp(app);
    await app.init();
    const server = await app.listen(0, "127.0.0.1");
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    const controller = new AbortController();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    try {
      const bad = await request(app.getHttpServer()).get(
        "/api/v1/watch/stream?chain=ethereum",
      );
      expect(bad.status).toBe(400);
      expect(bad.body.code).toBe("VALIDATION_ERROR");

      const res = await fetch(
        `http://127.0.0.1:${port}/api/v1/watch/stream?chain=bsc`,
        { signal: controller.signal },
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/event-stream");

      reader = res.body!.getReader();
      const decoder = new TextDecoder();
      const first = await reader.read();
      const chunk1 = decoder.decode(first.value);
      expect(chunk1).toContain("event: connected");

      bus.publishBatch(
        "bsc",
        "w-bsc",
        [
          {
            txHash: "0xabc",
            logIndex: "token:0x1",
            blockTime: new Date("2026-11-28T02:05:00Z"),
            direction: "SELL",
            tokenAddress: "0x1",
            tokenSymbol: "BIBI",
            amountRaw: "-500",
            tradeId: "bsc-dex:0",
            tradeAmountUi: "500",
            quoteTokenAddress: "native",
            quoteTokenSymbol: "BNB",
            quoteAmountUi: "0.2",
            priceQuote: "0.0004",
            valueUsd: "110.5",
            source: "BSC_RPC_DEX_SWAP",
          },
        ],
        1,
        "2026-11-28",
      );

      const second = await reader.read();
      const chunk2 = decoder.decode(second.value);
      expect(chunk2).toContain("event: activity");
      expect(chunk2).toContain('"tradeCount":0');
      expect(chunk2).toContain('"latestTrade":null');
      expect(chunk2).not.toContain('"tokenSymbol":"BIBI"');
    } finally {
      controller.abort();
      await reader?.cancel().catch(() => undefined);
      await app.close();
    }
  });
});
