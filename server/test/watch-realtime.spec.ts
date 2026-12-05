import { WatchDemandTracker } from "../src/modules/watch/watch-demand";
import { WatchDayRepository } from "../src/modules/watch/watch-day.repository";
import {
  WatchRealtimeService,
  type RealtimeSocket,
} from "../src/modules/watch/watch-realtime.service";
import { WatchRepository } from "../src/modules/watch/watch.repository";
import { WatchRpcProvider } from "../src/modules/watch/watch-rpc.provider";
import type { NetworkService } from "../src/common/network.service";

class FakeSocket implements RealtimeSocket {
  sent: string[] = [];
  closed = false;
  private listeners = new Map<string, ((ev: { data?: unknown }) => void)[]>();
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
    this.emit("close");
  }
  addEventListener(
    type: "open" | "message" | "close" | "error",
    listener: (ev: { data?: unknown }) => void,
  ) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  emit(type: "open" | "message" | "close" | "error", ev: { data?: unknown } = {}) {
    for (const fn of this.listeners.get(type) ?? []) fn(ev);
  }
}

describe("WatchRealtimeService WebSocket subscriptions", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("subscribes Solana finalized logs, ignores failed txs, debounces bursts, and wakes today job", async () => {
    const sockets: FakeSocket[] = [];
    const wallets = {
      list: jest.fn().mockResolvedValue([
        { id: "w-sol", address: "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6" },
      ]),
    };
    const dayJobs = { wakeForRealtime: jest.fn().mockResolvedValue(undefined) };
    const rpc = { wsUrl: jest.fn().mockReturnValue("wss://mainnet.helius-rpc.com/?api-key=test") };
    const demand = new WatchDemandTracker();
    const service = new WatchRealtimeService(
      wallets as unknown as WatchRepository,
      dayJobs as unknown as WatchDayRepository,
      rpc as unknown as WatchRpcProvider,
      demand,
      () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
    );

    await service.syncChain("solana");
    expect(sockets).toHaveLength(1);
    const sock = sockets[0];
    sock.emit("open");
    expect(demand.isRealtimeConnected("solana")).toBe(true);
    expect(demand.dayRefreshDelayMs("solana")).toBe(30 * 60 * 1000);
    expect(sock.sent).toHaveLength(1);
    const subReq = JSON.parse(sock.sent[0]) as { id: number; method: string };
    expect(subReq.method).toBe("logsSubscribe");

    // Acknowledge subscription ID
    sock.emit("message", { data: JSON.stringify({ jsonrpc: "2.0", id: subReq.id, result: 42 }) });

    // Failed tx notification is ignored
    sock.emit("message", {
      data: JSON.stringify({
        jsonrpc: "2.0",
        method: "logsNotification",
        params: { subscription: 42, result: { value: { err: { InstructionError: [0, "Custom"] } } } },
      }),
    });
    jest.advanceTimersByTime(5000);
    expect(dayJobs.wakeForRealtime).not.toHaveBeenCalled();

    // Burst of 2 successful tx notifications debounces to 1 immediate wakeForRealtime call
    for (let i = 0; i < 2; i++) {
      sock.emit("message", {
        data: JSON.stringify({
          jsonrpc: "2.0",
          method: "logsNotification",
          params: { subscription: 42, result: { value: { err: null, signature: `sig-${i}` } } },
        }),
      });
    }
    jest.advanceTimersByTime(2500);
    expect(dayJobs.wakeForRealtime).toHaveBeenCalledTimes(1);
    expect(dayJobs.wakeForRealtime).toHaveBeenCalledWith("w-sol", 0);

    service.onModuleDestroy();
    expect(sock.closed).toBe(true);
    expect(demand.isRealtimeConnected("solana")).toBe(false);
  });

  it("subscribes BSC incoming & outgoing ERC-20 logs and schedules 32s safety-lag wakeup", async () => {
    const sockets: FakeSocket[] = [];
    const wallets = {
      list: jest.fn().mockResolvedValue([
        { id: "w-bsc", address: "0xfb4e4fa492217d8401aa9e893c78707b61923953" },
      ]),
    };
    const dayJobs = { wakeForRealtime: jest.fn().mockResolvedValue(undefined) };
    const rpc = { wsUrl: jest.fn().mockReturnValue("wss://bnb-mainnet.g.alchemy.com/v2/test") };
    const service = new WatchRealtimeService(
      wallets as unknown as WatchRepository,
      dayJobs as unknown as WatchDayRepository,
      rpc as unknown as WatchRpcProvider,
      undefined,
      () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
    );

    await service.syncChain("bsc");
    const sock = sockets[0];
    sock.emit("open");
    // 2 subscriptions: outgoing Transfer + incoming Transfer
    expect(sock.sent).toHaveLength(2);
    const req1 = JSON.parse(sock.sent[0]) as { id: number; method: string };
    expect(req1.method).toBe("eth_subscribe");

    sock.emit("message", { data: JSON.stringify({ jsonrpc: "2.0", id: req1.id, result: "0xsub1" }) });
    sock.emit("message", {
      data: JSON.stringify({
        jsonrpc: "2.0",
        method: "eth_subscription",
        params: { subscription: "0xsub1", result: { transactionHash: "0xabc" } },
      }),
    });
    jest.advanceTimersByTime(3500);
    expect(dayJobs.wakeForRealtime).toHaveBeenCalledTimes(1);
    expect(dayJobs.wakeForRealtime).toHaveBeenCalledWith("w-bsc", 32_000);

    service.onModuleDestroy();
  });

  it("derives wss:// safely from HTTPS RPC URL and rejects unsafe ws:// overrides", () => {
    const prevSol = process.env.SOLANA_RPC_URL;
    const prevWs = process.env.SOLANA_RPC_WS_URL;
    const rpc = new WatchRpcProvider({ json: jest.fn() } as unknown as NetworkService);
    try {
      process.env.SOLANA_RPC_URL = "https://mainnet.helius-rpc.com/?api-key=demo";
      delete process.env.SOLANA_RPC_WS_URL;
      expect(rpc.wsUrl("solana")).toBe("wss://mainnet.helius-rpc.com/?api-key=demo");

      process.env.SOLANA_RPC_WS_URL = "ws://public.example/unsafe";
      expect(rpc.wsUrl("solana")).toBeNull();

      process.env.SOLANA_RPC_WS_URL = "ws://127.0.0.1:8900";
      expect(rpc.wsUrl("solana")).toBe("ws://127.0.0.1:8900");
    } finally {
      if (prevSol === undefined) delete process.env.SOLANA_RPC_URL;
      else process.env.SOLANA_RPC_URL = prevSol;
      if (prevWs === undefined) delete process.env.SOLANA_RPC_WS_URL;
      else process.env.SOLANA_RPC_WS_URL = prevWs;
    }
  });
});
