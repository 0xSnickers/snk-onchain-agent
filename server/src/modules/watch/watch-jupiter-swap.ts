import type { SolanaSwapProof } from "./watch-solana-route-swap";
import type { CollectedEvent } from "./watch-adapter";
import type {
  SolanaTransaction,
  SolanaInstruction,
} from "./watch-solana-types";
import { solanaExecutions } from "./watch-solana-execution";
import { pumpfunData } from "./watch-pumpfun-swap";
import {
  tokenAccountEvidence,
  SOLANA_TOKEN_PROGRAMS,
  SOLANA_SYSTEM,
  WSOL,
  rawTokenAmount,
  lamports,
} from "./watch-solana-evidence";

import {
  instructionKey,
  tradeDetails,
  TradeDetailsEvidence,
} from "./watch-trade-details";

export const JUPITER = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
/** Official RouteV2 layout, not Route or shared_accounts_route:
 * https://docs.rs/carbon-jupiter-swap-decoder/latest/src/carbon_jupiter_swap_decoder/instructions/route_v2.rs.html
 * https://carbon.sevenlabs.org/decoders/jupiter-swap
 * bb64facc31c4af14; in_amount u64, quoted_out_amount u64, slippage_bps u16,
 * platform_fee_bps u16, positive_slippage_bps u16, Vec<RoutePlanStepV2>.
 * Slots 0=signer authority, 1/2=user source/destination, 3/4=mints,
 * 5/6=token programs, 7=optional destination (self placeholder=None),
 * 8=event authority, 9=self. Remaining hop layouts/Swap enum are NOT guessed.
 * Committed descendant token CPIs prove the route; no standalone Orca coverage.
 */
export function classifyJupiterSwaps(
  tx: SolanaTransaction,
  owner: string,
  events: CollectedEvent[],
  prove?: (proof: SolanaSwapProof) => void,
) {
  if (
    tx.meta?.err !== null ||
    !tx.transaction.message.accountKeys?.some(
      (k) => k.pubkey === owner && k.signer,
    )
  )
    return;
  const executions = solanaExecutions(tx);
  if (!executions) return;
  const valid = tokenAccountEvidence(tx, executions);
  const details = new TradeDetailsEvidence();
  const evidence = new Map<CollectedEvent, Set<"BUY" | "SELL">>();
  function record(e: CollectedEvent, direction: "BUY" | "SELL") {
    const set = evidence.get(e) ?? new Set<"BUY" | "SELL">();
    set.add(direction);
    evidence.set(e, set);
  }
  for (const [i, execution] of executions) {
    if (i.programId !== JUPITER || !execution.committed) continue;
    const a = i.accounts,
      bytes = pumpfunData(i.data);
    if (
      !a ||
      a.length < 10 ||
      !bytes ||
      bytes.length < 34 ||
      bytes.subarray(0, 8).toString("hex") !== "bb64facc31c4af14" ||
      a[0] !== owner ||
      a[9] !== JUPITER ||
      a[1] === a[2] ||
      a[3] === a[4] ||
      !SOLANA_TOKEN_PROGRAMS.has(a[5]) ||
      !SOLANA_TOKEN_PROGRAMS.has(a[6]) ||
      !valid(a[1], owner, a[3]) ||
      !valid(a[2], owner, a[4]) ||
      (a[7] !== JUPITER && (a[7] !== a[2] || !valid(a[7], owner, a[4])))
    )
      continue;
    const input = bytes.readBigUInt64LE(8),
      quoted = bytes.readBigUInt64LE(16),
      slippage = bytes.readUInt16LE(24);
    if (!input || !quoted || slippage > 10000) continue;
    const totals = [0n, 0n];
    function inspect(child: SolanaInstruction) {
      const e = executions!.get(child);
      if (!e?.committed) return;
      const info = child.parsed?.info,
        amount = rawTokenAmount(child);
      if (
        info &&
        amount !== null &&
        ["transfer", "transferChecked"].includes(child.parsed?.type ?? "") &&
        info.source !== info.destination
      ) {
        for (const side of [0, 1]) {
          if (
            child.programId !== a![5 + side] ||
            (info.mint && info.mint !== a![3 + side])
          )
            continue;
          const user = side === 0 ? info.source : info.destination;
          const other = side === 0 ? info.destination : info.source;
          if (
            user === a![1 + side] &&
            other &&
            valid(other, undefined, a![3 + side])
          )
            totals[side] += amount;
        }
      }
      e.children.forEach(inspect);
    }
    execution.children.forEach(inspect);
    if (
      totals[0] !== input ||
      totals[1] <= 0n ||
      totals[1] < (quoted * (10000n - BigInt(slippage))) / 10000n
    )
      continue;
    prove?.({
      instruction: i,
      input: { mint: a[3], account: a[1], raw: totals[0] },
      output: { mint: a[4], account: a[2], raw: totals[1] },
    });
    for (const event of events) {
      if (!event.amountRaw) continue;
      for (const side of [0, 1]) {
        if (
          event.tokenAddress === a[3 + side] &&
          event.logIndex === `token:${a[3 + side]}`
        ) {
          record(event, side === 0 ? "SELL" : "BUY");
          details.record(
            event,
            tradeDetails(
              tx,
              `jupiter:${instructionKey(tx, i)}`,
              a[3 + side],
              totals[side],
              a[4 - side],
              totals[1 - side],
            ),
          );
        }
      }
      if (
        a[3] !== WSOL ||
        events.some((e) => e.tokenAddress === WSOL) ||
        event.tokenAddress !== "native" ||
        event.amountRaw !== (-input).toString()
      )
        continue;
      // Match the funding transfer identity as well as its exact amount. A tip
      // of the same size is not evidence for the temporary WSOL input.
      for (const [funding, e] of executions) {
        const info = funding.parsed?.info;
        if (
          !e.committed ||
          funding.programId !== SOLANA_SYSTEM ||
          funding.parsed?.type !== "transfer" ||
          info?.source !== owner ||
          info.destination !== a[1] ||
          lamports(info.lamports) !== input
        )
          continue;
        const group = tx.meta.innerInstructions?.find((g) =>
          g.instructions.includes(funding),
        );
        const key = group
          ? `${group.index}:${group.instructions.indexOf(funding)}`
          : `${tx.transaction.message.instructions.indexOf(funding)}`;
        if (event.logIndex === `native:${key}`) {
          record(event, "SELL");
          details.record(
            event,
            tradeDetails(
              tx,
              `jupiter:${instructionKey(tx, i)}`,
              a[3],
              totals[0],
              a[4],
              totals[1],
            ),
          );
        }
      }
    }
  }
  for (const [event, directions] of evidence) {
    if (
      event.direction !== "TRANSFER" ||
      directions.size !== 1 ||
      !event.amountRaw
    )
      continue;
    const direction = BigInt(event.amountRaw) > 0n ? "BUY" : "SELL";
    if (directions.has(direction)) {
      event.direction = direction;
      event.source = "SOLANA_RPC_JUPITER_ROUTE_SWAP";
    }
  }
  details.apply("SOLANA_RPC_JUPITER_ROUTE_SWAP");
}
