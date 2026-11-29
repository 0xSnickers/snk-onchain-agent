import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { WatchDayRepository } from "./watch-day.repository";
import { WatchDemandTracker } from "./watch-demand";
import { WatchRepository } from "./watch.repository";
import { WatchRpcProvider } from "./watch-rpc.provider";

const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const MAX_SUBSCRIBED_WALLETS = 25;
const PING_INTERVAL_MS = 45_000;
const BSC_SAFETY_WAKE_DELAY_MS = 32_000;
const SOLANA_DEBOUNCE_MS = 2_000;
const BSC_DEBOUNCE_MS = 3_000;

export interface RealtimeSocket {
  send(data: string): void;
  close(): void;
  addEventListener(
    type: "open" | "message" | "close" | "error",
    listener: (event: { data?: unknown }) => void,
  ): void;
}

export type RealtimeSocketFactory = (url: string) => RealtimeSocket;

interface ChainConn {
  socket: RealtimeSocket | null;
  pingTimer?: NodeJS.Timeout;
  reconnectTimer?: NodeJS.Timeout;
  reconnectAttempt: number;
  walletKey: string;
  reqId: number;
  pendingReqToWallet: Map<number, string>;
  subIdToWallet: Map<string, string>;
}

const defaultWsFactory: RealtimeSocketFactory = (url) =>
  new globalThis.WebSocket(url) as unknown as RealtimeSocket;

const padEvmAddress = (address: string) =>
  "0x" + address.replace(/^0x/i, "").toLowerCase().padStart(64, "0");

/** Event-driven WebSocket listener for watched Solana & BSC addresses.
 * Subscribes via Solana `logsSubscribe(finalized)` and BSC `eth_subscribe("logs")`
 * on the configured RPC endpoints, waking today's WatchDayJob only when real
 * on-chain activity is observed (0 idle polling credits).
 */
@Injectable()
export class WatchRealtimeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WatchRealtimeService.name);
  private readonly conns = new Map<ActiveWatchChain, ChainConn>();
  private readonly wakeTimers = new Map<string, NodeJS.Timeout>();
  private stopping = false;

  constructor(
    private readonly wallets: WatchRepository,
    private readonly dayJobs: WatchDayRepository,
    private readonly rpc: WatchRpcProvider,
    @Optional() private readonly demand?: WatchDemandTracker,
    @Optional()
    private readonly wsFactory: RealtimeSocketFactory = defaultWsFactory,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === "test") return;
    if (process.env.WATCH_WS_ENABLED === "false") return;
    if (typeof globalThis.WebSocket !== "function") return;
    void this.syncChain("solana");
    void this.syncChain("bsc");
  }

  onModuleDestroy() {
    this.stopping = true;
    for (const timer of this.wakeTimers.values()) clearTimeout(timer);
    this.wakeTimers.clear();
    for (const chain of ["solana", "bsc"] as const) this.teardown(chain);
  }

  async syncChain(chain: ActiveWatchChain, attempt = 0): Promise<void> {
    if (this.stopping || process.env.WATCH_WS_ENABLED === "false") return;
    const url = this.rpc.wsUrl(chain);
    if (!url) return this.teardown(chain);
    let rows: { id: string; address: string }[];
    try {
      rows = (await this.wallets.list(chain)).slice(0, MAX_SUBSCRIBED_WALLETS);
    } catch {
      const existing = this.conns.get(chain);
      if (attempt > 0 && existing) {
        existing.reconnectAttempt = attempt;
        this.scheduleReconnect(chain, existing);
      }
      return;
    }
    if (!rows.length) return this.teardown(chain);
    const walletKey = rows
      .map((w) => `${w.id}:${w.address}`)
      .sort()
      .join("|");
    const existing = this.conns.get(chain);
    if (attempt === 0 && existing?.socket && existing.walletKey === walletKey)
      return;
    this.teardown(chain);
    this.connect(chain, url, rows, walletKey, attempt);
  }

  private connect(
    chain: ActiveWatchChain,
    url: string,
    rows: { id: string; address: string }[],
    walletKey: string,
    attempt: number,
  ) {
    if (this.stopping) return;
    const conn: ChainConn = {
      socket: null,
      reconnectAttempt: attempt,
      walletKey,
      reqId: 1,
      pendingReqToWallet: new Map(),
      subIdToWallet: new Map(),
    };
    this.conns.set(chain, conn);

    let socket: RealtimeSocket;
    try {
      socket = this.wsFactory(url);
    } catch {
      this.scheduleReconnect(chain, conn);
      return;
    }
    conn.socket = socket;

    socket.addEventListener("open", () => {
      if (this.conns.get(chain) !== conn || this.stopping) return;
      conn.reconnectAttempt = 0;
      this.demand?.setRealtimeConnected(chain, true);
      this.subscribeWallets(chain, conn, rows);
      conn.pingTimer = setInterval(() => {
        if (this.conns.get(chain) !== conn || this.stopping) return;
        try {
          const method = chain === "solana" ? "getHealth" : "eth_chainId";
          socket.send(
            JSON.stringify({ jsonrpc: "2.0", id: conn.reqId++, method, params: [] }),
          );
        } catch {
          // Close handler will trigger reconnect.
        }
      }, PING_INTERVAL_MS);
      conn.pingTimer.unref();
    });

    socket.addEventListener("message", (event) => {
      if (this.conns.get(chain) !== conn || this.stopping) return;
      this.handleMessage(chain, conn, event.data);
    });

    const onDisconnect = () => {
      if (this.conns.get(chain) !== conn) return;
      this.demand?.setRealtimeConnected(chain, false);
      if (conn.pingTimer) clearInterval(conn.pingTimer);
      conn.pingTimer = undefined;
      conn.socket = null;
      if (!this.stopping) this.scheduleReconnect(chain, conn);
    };
    socket.addEventListener("close", onDisconnect);
    socket.addEventListener("error", onDisconnect);
  }

  private subscribeWallets(
    chain: ActiveWatchChain,
    conn: ChainConn,
    rows: { id: string; address: string }[],
  ) {
    const socket = conn.socket;
    if (!socket) return;
    for (const wallet of rows) {
      if (chain === "solana") {
        const id = conn.reqId++;
        conn.pendingReqToWallet.set(id, wallet.id);
        socket.send(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            method: "logsSubscribe",
            params: [{ mentions: [wallet.address] }, { commitment: "finalized" }],
          }),
        );
      } else {
        const padded = padEvmAddress(wallet.address);
        for (const topics of [
          [ERC20_TRANSFER_TOPIC, padded],
          [ERC20_TRANSFER_TOPIC, null, padded],
        ]) {
          const id = conn.reqId++;
          conn.pendingReqToWallet.set(id, wallet.id);
          socket.send(
            JSON.stringify({
              jsonrpc: "2.0",
              id,
              method: "eth_subscribe",
              params: ["logs", { topics }],
            }),
          );
        }
      }
    }
  }

  private handleMessage(chain: ActiveWatchChain, conn: ChainConn, raw: unknown) {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(raw)) as Record<string, unknown>;
    } catch {
      return;
    }
    if (typeof msg.id === "number" && msg.result !== undefined) {
      const walletId = conn.pendingReqToWallet.get(msg.id);
      if (walletId) {
        conn.pendingReqToWallet.delete(msg.id);
        conn.subIdToWallet.set(String(msg.result), walletId);
      }
      return;
    }
    const params = msg.params as
      | { subscription?: unknown; result?: { value?: { err?: unknown } } }
      | undefined;
    if (
      (chain === "solana" && msg.method === "logsNotification") ||
      (chain === "bsc" && msg.method === "eth_subscription")
    ) {
      if (params?.subscription === undefined) return;
      if (chain === "solana" && params.result?.value?.err != null) return;
      const walletId = conn.subIdToWallet.get(String(params.subscription));
      if (walletId) this.scheduleWake(chain, walletId);
    }
  }

  private scheduleWake(chain: ActiveWatchChain, walletId: string) {
    const key = `${chain}:${walletId}`;
    if (this.wakeTimers.has(key)) return;
    const debounceMs = chain === "solana" ? SOLANA_DEBOUNCE_MS : BSC_DEBOUNCE_MS;
    const delayMs = chain === "solana" ? 0 : BSC_SAFETY_WAKE_DELAY_MS;
    const timer = setTimeout(() => {
      this.wakeTimers.delete(key);
      void this.dayJobs.wakeForRealtime(walletId, delayMs).catch(() => {
        this.logger.warn(`WATCH_REALTIME_WAKE_FAILED: ${chain}`);
      });
    }, debounceMs);
    timer.unref();
    this.wakeTimers.set(key, timer);
  }

  private scheduleReconnect(chain: ActiveWatchChain, conn: ChainConn) {
    if (this.stopping || conn.reconnectTimer) return;
    const delay = Math.min(60_000, 3_000 * 2 ** Math.min(conn.reconnectAttempt, 5));
    conn.reconnectTimer = setTimeout(() => {
      conn.reconnectTimer = undefined;
      if (!this.stopping) void this.syncChain(chain, conn.reconnectAttempt + 1);
    }, delay);
    conn.reconnectTimer.unref();
  }

  private teardown(chain: ActiveWatchChain) {
    const conn = this.conns.get(chain);
    this.conns.delete(chain);
    this.demand?.setRealtimeConnected(chain, false);
    if (!conn) return;
    if (conn.pingTimer) clearInterval(conn.pingTimer);
    if (conn.reconnectTimer) clearTimeout(conn.reconnectTimer);
    try {
      conn.socket?.close();
    } catch {
      // ignore close errors
    }
  }
}
