import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { CollectionResult } from "./watch-adapter";
import { parseSolana, type SolanaTransaction } from "./watch-solana-parser";
import { WatchRpcProvider, watchFailure } from "./watch-rpc.provider";

const PAGE = 10;
@Injectable()
export class WatchSolanaAdapter {
  constructor(private readonly rpc: WatchRpcProvider) {}
  async collect(
    address: string,
    cursor: Prisma.JsonValue,
  ): Promise<CollectionResult> {
    const state = (cursor ?? {}) as Record<string, string>;
    const genesis = await this.rpc.read<string>("solana", "getGenesisHash", []);
    if (genesis !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d")
      throw watchFailure("WATCH_RPC_CHAIN_MISMATCH");
    const options = {
      limit: PAGE,
      commitment: "finalized",
      ...(state.head ? { until: state.head } : {}),
      ...(state.before ? { before: state.before } : {}),
    };
    const signatures = await this.rpc.read<
      { signature: string; err: unknown }[]
    >("solana", "getSignaturesForAddress", [address, options]);
    if (
      !Array.isArray(signatures) ||
      signatures.length > PAGE ||
      signatures.some((s) => !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(s.signature))
    )
      throw watchFailure();
    const events: CollectionResult["events"] = [];
    const okSigs = [...signatures].reverse().filter((s) => !s.err);
    const txCalls = okSigs.map((s) => ({
      method: "getTransaction",
      params: [
        s.signature,
        {
          encoding: "jsonParsed",
          commitment: "finalized",
          maxSupportedTransactionVersion: 1,
        },
      ],
    }));
    const txs: (SolanaTransaction | null)[] = this.rpc.readBatch
      ? await this.rpc.readBatch<SolanaTransaction | null>("solana", txCalls)
      : await Promise.all(
          txCalls.map((c) =>
            this.rpc.read<SolanaTransaction | null>("solana", c.method, c.params),
          ),
        );
    for (let idx = 0; idx < okSigs.length; idx++) {
      const tx = txs[idx];
      if (!tx) throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
      events.push(...parseSolana(tx, address, okSigs[idx].signature));
    }
    // Bootstrap is deliberately bounded to the latest ten signatures. Thereafter drain every
    // page to the previous head before advancing it, so busy wallets do not skip a page.
    const target = state.target || signatures[0]?.signature || state.head;
    const catchUp = Boolean(state.head && signatures.length === PAGE);
    return {
      events,
      catchUp,
      cursor: catchUp
        ? { head: state.head, target, before: signatures.at(-1)!.signature }
        : target
          ? { head: target }
          : {},
    };
  }
}
