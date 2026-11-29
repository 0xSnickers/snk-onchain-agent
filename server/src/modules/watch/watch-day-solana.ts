import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { parseSolana, type SolanaTransaction } from "./watch-solana-parser";
import { WatchRpcProvider, watchFailure } from "./watch-rpc.provider";
import type { CollectedEvent } from "./watch-adapter";

export interface DayResult {
  events: CollectedEvent[];
  cursor: Prisma.InputJsonObject;
  complete: boolean;
  coveredThrough: Date;
}
interface Signature { signature: string; err: unknown; blockTime: number | null }
const PAGE = process.env.NODE_ENV === "test" ? 10 : 25;
const TX_PACE_MS = process.env.NODE_ENV === "test" ? 0 : 50;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
export class WatchDaySolana {
  private genesisVerified = false;
  constructor(private readonly rpc: WatchRpcProvider) {}
  async collect(address: string, from: Date, to: Date, cursor: Prisma.JsonValue): Promise<DayResult> {
    if (process.env.NODE_ENV === "test" || !this.genesisVerified) {
      if (await this.rpc.read("solana", "getGenesisHash", []) !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d")
        throw watchFailure("WATCH_RPC_CHAIN_MISMATCH");
      this.genesisVerified = true;
    }
    const state = (cursor ?? {}) as Record<string, string>;
    let through = state.through;
    if (!state.before) {
      const slot = await this.rpc.read<number>("solana", "getSlot", [{ commitment: "finalized" }]);
      const time = await this.rpc.read<number | null>("solana", "getBlockTime", [slot]);
      if (!Number.isSafeInteger(time) || time! <= 0) throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
      through = new Date(Math.min(to.getTime(), (time! + 1) * 1000)).toISOString();
    }
    const signatures = await this.rpc.read<Signature[]>("solana", "getSignaturesForAddress", [address, {
      limit: PAGE, commitment: "finalized",
      ...(state.before ? { before: state.before } : {}),
      ...(state.head ? { until: state.head } : {}),
    }]);
    if (!Array.isArray(signatures) || signatures.length > PAGE || signatures.some(s => !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(s.signature)))
      throw watchFailure();
    if (state.before && signatures.some(s => s.signature === state.before)) throw watchFailure();
    const events: CollectedEvent[] = [];
    let boundary = false;
    const candidates: Signature[] = [];
    for (const s of signatures) {
      const known = Number.isSafeInteger(s.blockTime) && s.blockTime! > 0;
      if (known && s.blockTime! * 1000 < from.getTime()) { boundary = true; break; }
      if (s.err || (known && s.blockTime! * 1000 >= to.getTime())) continue;
      candidates.push(s);
    }
    const txCalls = candidates.map((s) => ({
      method: "getTransaction",
      params: [s.signature, {
        encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 1,
      }],
    }));
    const txs: (SolanaTransaction | null)[] = [];
    if (this.rpc.readBatch) {
      if (txCalls.length && TX_PACE_MS > 0) await sleep(TX_PACE_MS);
      txs.push(...await this.rpc.readBatch<SolanaTransaction | null>("solana", txCalls));
    } else {
      for (const c of txCalls) {
        if (TX_PACE_MS > 0) await sleep(TX_PACE_MS);
        txs.push(await this.rpc.read<SolanaTransaction | null>("solana", c.method, c.params));
      }
    }
    for (let idx = 0; idx < candidates.length; idx++) {
      const s = candidates[idx];
      const known = Number.isSafeInteger(s.blockTime) && s.blockTime! > 0;
      const tx = txs[idx];
      if (!tx || !Number.isSafeInteger(tx.blockTime) || tx.blockTime! <= 0 || !tx.meta)
        throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
      if (known && tx.blockTime !== s.blockTime) throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
      if (tx.blockTime! * 1000 < from.getTime()) { boundary = true; break; }
      if (tx.blockTime! * 1000 < to.getTime()) events.push(...parseSolana(tx, address, s.signature));
    }
    // Only the lower day boundary or exhausted address index completes a scan.
    const complete = boundary || signatures.length === 0;
    const target = state.target || signatures[0]?.signature || state.head;
    return {
      events, complete, coveredThrough: new Date(through!),
      cursor: complete ? (target ? { head: target } : {}) : {
        ...(state.head ? { head: state.head } : {}),
        target, before: signatures.at(-1)!.signature, through,
      },
    };
  }
}
