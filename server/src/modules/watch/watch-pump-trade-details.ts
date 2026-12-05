import { decimalAmount, type CollectedEvent } from "./watch-adapter";
import type {
  SolanaTransaction,
  SolanaInstruction,
} from "./watch-solana-types";
import {
  instructionKey,
  tradeDetails,
  TradeDetailsEvidence,
} from "./watch-trade-details";

export function recordPumpTradeDetails({
  tx,
  i,
  events,
  totals,
  buy,
  nativeQuote,
  sellProof,
  nativeEvidence,
  details,
  curve,
}: {
  tx: SolanaTransaction;
  i: SolanaInstruction;
  events: CollectedEvent[];
  totals: bigint[];
  buy: boolean;
  nativeQuote: boolean;
  sellProof: { base: bigint; net: bigint } | null;
  nativeEvidence: Map<CollectedEvent, Set<"BUY" | "SELL">>;
  details: TradeDetailsEvidence;
  curve: number;
}) {
  const a = i.accounts!;
  const id = `pump:${instructionKey(tx, i)}`;
  // A direct Pump lamport credit has no System instruction. Add a separate
  // stable evidence identity only when authenticated event + balances + CPI agree.
  if (
    sellProof &&
    sellProof.base === totals[0] &&
    events.some(
      (e) =>
        e.logIndex === `token:${a[1]}` &&
        e.amountRaw === (-totals[0]).toString(),
    )
  ) {
    const received: CollectedEvent = {
      txHash: events[0].txHash,
      logIndex: `native:${id}`,
      blockTime: events[0].blockTime,
      direction: "BUY",
      tokenAddress: "native",
      tokenSymbol: "SOL",
      tokenName: "Solana",
      amountRaw: sellProof.net.toString(),
      amountUi: decimalAmount(sellProof.net, 9),
      valueUsd: null,
      counterparty: a[curve],
      source: "SOLANA_RPC_PUMPFUN_BONDING_SWAP",
    };
    events.push(received);
    details.record(
      received,
      tradeDetails(tx, id, "native", sellProof.net, a[1], totals[0]),
    );
  }
  // Exclusive curve debit alone remains directional evidence, not an exact net price.
  if (!nativeQuote || buy || sellProof)
    for (const e of events) {
      const side =
        e.tokenAddress === a[1]
          ? 0
          : e.tokenAddress === a[2] ||
              (nativeQuote &&
                e.tokenAddress === "native" &&
                nativeEvidence.has(e))
            ? 1
            : -1;
      if (side < 0 || (side === 0 && e.logIndex !== `token:${a[1]}`)) continue;
      if (
        side === 0 &&
        e.amountRaw !== (buy ? totals[0] : -totals[0]).toString()
      )
        continue;
      details.record(
        e,
        tradeDetails(
          tx,
          id,
          a[1 + side],
          totals[side],
          a[2 - side],
          totals[1 - side],
        ),
      );
    }
}
