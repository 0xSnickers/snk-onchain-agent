import type { CollectedEvent } from "./watch-adapter";
import type {
  SolanaInstruction,
  SolanaTransaction,
} from "./watch-solana-types";
import { solanaExecutions } from "./watch-solana-execution";
import {
  SOLANA_SYSTEM,
  SOLANA_TOKEN_PROGRAMS,
  WSOL,
  lamports,
} from "./watch-solana-evidence";
import { instructionKey, tradeDetails } from "./watch-trade-details";

const PUMP = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
const JUPITER = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
type Leg = { mint: string; account: string; raw: bigint };
export type SolanaSwapProof = {
  instruction: SolanaInstruction;
  input: Leg;
  output: Leg;
};

/** Compose exactly two independently proven sibling swaps. The wrapper's name
 * supplies no evidence: committed strict decoders, identical intermediate ATA,
 * mint and exact quantity must join the hops in execution order. Other layouts,
 * side transfers or unproven hops clear partial prices and fail closed.
 */
export function classifyComposedSolanaSwaps(
  tx: SolanaTransaction,
  owner: string,
  events: CollectedEvent[],
  proofs: SolanaSwapProof[],
) {
  const executions = solanaExecutions(tx);
  for (const [index, root] of tx.transaction.message.instructions.entries()) {
    const direct =
      tx.meta?.innerInstructions
        ?.find((g) => g.index === index)
        ?.instructions.filter((i) => i.stackHeight === 2) ?? [];
    const swaps = direct.filter(
      (i) =>
        [PUMP, JUPITER].includes(i.programId) && (i.accounts?.length ?? 0) > 1,
    );
    if (
      !swaps.some((i) => i.programId === PUMP) ||
      !swaps.some((i) => i.programId === JUPITER)
    )
      continue;
    const ids = new Set(
      swaps.map(
        (i) =>
          `${i.programId === PUMP ? "pumpswap" : "jupiter"}:${instructionKey(tx, i)}`,
      ),
    );
    // A route-local intermediate quote is not the composed trade's output.
    for (const event of events) {
      const partialWithoutDetails =
        !event.tradeId &&
        ["SOLANA_RPC_PUMPSWAP_SWAP", "SOLANA_RPC_JUPITER_ROUTE_SWAP"].includes(
          event.source,
        ) &&
        (swaps.some((i) =>
          [i.accounts?.[3], i.accounts?.[4]].includes(event.tokenAddress),
        ) ||
          event.logIndex.startsWith(`native:${index}:`) ||
          event.logIndex.startsWith(`native:close:${index}:`));
      if (!ids.has(event.tradeId ?? "") && !partialWithoutDetails) continue;
      event.direction = "TRANSFER";
      event.source =
        event.tokenAddress === "native"
          ? event.logIndex.startsWith("native:close:")
            ? "SOLANA_RPC_TOKEN_CLOSE"
            : "SOLANA_RPC_SYSTEM_TRANSFER"
          : "SOLANA_RPC_TOKEN_BALANCE_DELTA";
      Object.assign(event, {
        tradeId: null,
        tradeAmountUi: null,
        quoteTokenAddress: null,
        quoteTokenSymbol: null,
        quoteAmountUi: null,
        priceQuote: null,
      });
    }
    const execution = executions?.get(root);
    if (!execution?.committed) continue;
    const chain = swaps.map((i) => proofs.find((p) => p.instruction === i));
    if (chain.length !== 2 || !chain[0] || !chain[1]) continue;
    const [first, last] = [chain[0], chain[1]];
    if (
      first.output.mint !== last.input.mint ||
      first.output.account !== last.input.account ||
      first.output.raw !== last.input.raw ||
      first.input.mint === last.output.mint ||
      execution.children.some(
        (i) =>
          !swaps.includes(i) &&
          !(
            (i.programId === SOLANA_SYSTEM && i.parsed?.type === "transfer") ||
            (SOLANA_TOKEN_PROGRAMS.has(i.programId) &&
              ["syncNative", "closeAccount"].includes(i.parsed?.type ?? ""))
          ),
      )
    )
      continue;
    const id = `route:${instructionKey(tx, root)}`;
    for (const [leg, quote, direction] of [
      [first.input, last.output, "SELL"],
      [last.output, first.input, "BUY"],
    ] as const) {
      const signed = direction === "SELL" ? -leg.raw : leg.raw;
      const event = events.find(
        (e) =>
          e.logIndex === `token:${leg.mint}` &&
          e.amountRaw === signed.toString(),
      );
      const funding =
        leg.mint === WSOL && direction === "SELL"
          ? execution.children.filter(
              (i) =>
                i.programId === SOLANA_SYSTEM &&
                i.parsed?.type === "transfer" &&
                i.parsed.info?.source === owner &&
                i.parsed.info.destination === leg.account &&
                lamports(i.parsed.info.lamports) === leg.raw,
            )
          : [];
      const native =
        funding.length === 1
          ? events.find(
              (e) =>
                e.tokenAddress === "native" &&
                e.logIndex === `native:${instructionKey(tx, funding[0])}` &&
                e.amountRaw === signed.toString(),
            )
          : undefined;
      const matched = event ?? native;
      const details = tradeDetails(
        tx,
        id,
        leg.mint,
        leg.raw,
        quote.mint,
        quote.raw,
      );
      if (matched && details)
        Object.assign(matched, details, {
          direction,
          source: "SOLANA_RPC_DEX_SWAP",
        });
    }
  }
}
