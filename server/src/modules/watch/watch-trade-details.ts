import type { CollectedEvent } from "./watch-adapter";
import { decimalAmount } from "./watch-adapter";
import type {
  SolanaInstruction,
  SolanaTransaction,
} from "./watch-solana-types";
import { WSOL } from "./watch-solana-evidence";

export function instructionKey(tx: SolanaTransaction, i: SolanaInstruction) {
  const group = tx.meta?.innerInstructions?.find((g) =>
    g.instructions.includes(i),
  );
  return group
    ? `${group.index}:${group.instructions.indexOf(i)}`
    : `${tx.transaction.message.instructions.indexOf(i)}`;
}

export function mintDecimals(tx: SolanaTransaction, mint: string) {
  if (mint === "native" || mint === WSOL) return 9;
  const values = [
    ...(tx.meta?.preTokenBalances ?? []),
    ...(tx.meta?.postTokenBalances ?? []),
  ]
    .filter((b) => b.mint === mint)
    .map((b) => b.uiTokenAmount.decimals);
  return values.length &&
    values.every(
      (d) => d === values[0] && Number.isInteger(d) && d >= 0 && d <= 255,
    )
    ? values[0]
    : null;
}

/** A truncated 36-place rational, never IEEE754 or current market valuation. */
export function quotePrice(
  base: bigint,
  baseDecimals: number,
  quote: bigint,
  quoteDecimals: number,
) {
  return decimalAmount(
    (quote * 10n ** BigInt(baseDecimals + 36)) /
      (base * 10n ** BigInt(quoteDecimals)),
    36,
  );
}

export function tradeDetails(
  tx: SolanaTransaction,
  id: string,
  mint: string,
  raw: bigint,
  quoteMint: string,
  quoteRaw: bigint,
) {
  const decimals = mintDecimals(tx, mint),
    quoteDecimals = mintDecimals(tx, quoteMint);
  if (
    decimals === null ||
    quoteDecimals === null ||
    raw <= 0n ||
    quoteRaw <= 0n
  )
    return null;
  return {
    tradeId: id,
    tradeAmountUi: decimalAmount(raw, decimals),
    quoteTokenAddress: quoteMint === WSOL ? "native" : quoteMint,
    quoteTokenSymbol:
      quoteMint === WSOL || quoteMint === "native"
        ? "SOL"
        : quoteMint === "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
          ? "USDC"
          : quoteMint === "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"
            ? "USDT"
            : null,
    quoteAmountUi: decimalAmount(quoteRaw, quoteDecimals),
    priceQuote: quotePrice(raw, decimals, quoteRaw, quoteDecimals),
  };
}

/** Multiple proven swaps sharing one wallet net event are ambiguous: leave details null. */
export class TradeDetailsEvidence {
  private candidates = new Map<
    CollectedEvent,
    ReturnType<typeof tradeDetails>[]
  >();
  record(event: CollectedEvent, details: ReturnType<typeof tradeDetails>) {
    this.candidates.set(event, [
      ...(this.candidates.get(event) ?? []),
      details,
    ]);
  }
  apply(source: string) {
    for (const [event, candidates] of this.candidates)
      if (
        candidates.length === 1 &&
        candidates[0] &&
        event.source === source &&
        ["BUY", "SELL"].includes(event.direction)
      )
        Object.assign(event, candidates[0]);
  }
}
