import {
  classifyComposedSolanaSwaps,
  type SolanaSwapProof,
} from "./watch-solana-route-swap";
import type { CollectedEvent } from "./watch-adapter";
import { decimalAmount } from "./watch-adapter";
import { watchFailure } from "./watch-rpc.provider";

import type { SolanaTransaction } from "./watch-solana-types";
import { classifyPumpSwaps } from "./watch-solana-swap";
import { classifyPumpfunSwaps } from "./watch-pumpfun-swap";
import { classifyJupiterSwaps } from "./watch-jupiter-swap";
import { classifyGenericSolanaDexSwaps } from "./watch-solana-dex-swap";
import { closedNativeFlows } from "./watch-solana-close";
export type { SolanaTransaction } from "./watch-solana-types";

/** Owner-scoped SPL net changes, plus explicitly decoded native transfers (never gas/rent guesses). */
export function parseSolana(
  tx: SolanaTransaction,
  owner: string,
  txHash: string,
): CollectedEvent[] {
  if (!tx.meta || !Array.isArray(tx.transaction?.message?.instructions))
    throw watchFailure();
  if (tx.meta.err) return [];
  if (!Number.isSafeInteger(tx.blockTime) || tx.blockTime! <= 0)
    throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
  if (
    !Array.isArray(tx.meta.preTokenBalances) ||
    !Array.isArray(tx.meta.postTokenBalances)
  )
    throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
  const blockTime = new Date(tx.blockTime! * 1000);
  const balances = new Map<string, { raw: bigint; decimals: number }>();
  const owned = new Map<number, string>();
  for (const b of [...tx.meta.preTokenBalances, ...tx.meta.postTokenBalances])
    if (b.owner) owned.set(b.accountIndex, b.owner);
  for (const [entries, sign] of [
    [tx.meta.preTokenBalances, -1n],
    [tx.meta.postTokenBalances, 1n],
  ] as const) {
    for (const b of entries) {
      if ((b.owner ?? owned.get(b.accountIndex)) !== owner) continue;
      const { amount, decimals } = b.uiTokenAmount;
      if (
        !/^\d+$/.test(amount) ||
        !Number.isInteger(decimals) ||
        decimals < 0 ||
        decimals > 255
      )
        throw watchFailure();
      const previous = balances.get(b.mint);
      if (previous && previous.decimals !== decimals) throw watchFailure();
      balances.set(b.mint, {
        raw: (previous?.raw ?? 0n) + sign * BigInt(amount),
        decimals,
      });
    }
  }
  // Net changes stay TRANSFER until a separate decoder supplies two-sided swap evidence.
  const events: CollectedEvent[] = [...balances]
    .filter(([, b]) => b.raw !== 0n)
    .map(([mint, b]) => ({
      txHash,
      logIndex: `token:${mint}`,
      blockTime,
      direction: "TRANSFER",
      tokenAddress: mint,
      tokenSymbol: null,
      tokenName: null,
      imageUrl: null,
      amountRaw: b.raw.toString(),
      amountUi: decimalAmount(b.raw, b.decimals),
      valueUsd: null,
      counterparty: null,
      source: "SOLANA_RPC_TOKEN_BALANCE_DELTA",
    }));
  const instructions = tx.transaction.message.instructions.map((i, index) => ({
    i,
    key: `${index}`,
  }));
  for (const group of tx.meta.innerInstructions ?? [])
    group.instructions.forEach((i, index) =>
      instructions.push({ i, key: `${group.index}:${index}` }),
    );
  const closeFlows = closedNativeFlows(tx, owner);
  for (const { i, key } of instructions) {
    const close = i.parsed?.type === "closeAccount" && closeFlows.has(i);
    if (
      !close &&
      (i.programId !== "11111111111111111111111111111111" ||
        i.parsed?.type !== "transfer")
    )
      continue;
    const info = i.parsed!.info;
    if (
      !info ||
      (!close && info.source !== owner && info.destination !== owner) ||
      info.source === info.destination
    )
      continue;
    if (!close && (!Number.isSafeInteger(info.lamports) || info.lamports! < 0))
      throw watchFailure();
    const raw =
      closeFlows.get(i) ??
      BigInt(info.lamports!) * (info.source === owner ? -1n : 1n);
    if (raw === 0n) continue;
    events.push({
      txHash,
      logIndex: close ? `native:close:${key}` : `native:${key}`,
      blockTime,
      direction: "TRANSFER",
      tokenAddress: "native",
      tokenSymbol: "SOL",
      tokenName: "Solana",
      imageUrl: null,
      amountRaw: raw.toString(),
      amountUi: decimalAmount(raw, 9),
      valueUsd: null,
      counterparty: close
        ? info.account
        : info.source === owner
          ? info.destination
          : info.source,
      source: close ? "SOLANA_RPC_TOKEN_CLOSE" : "SOLANA_RPC_SYSTEM_TRANSFER",
    });
  }
  const proofs: SolanaSwapProof[] = [];
  classifyPumpSwaps(tx, owner, events, (proof) => proofs.push(proof));
  classifyPumpfunSwaps(tx, owner, events);
  classifyJupiterSwaps(tx, owner, events, (proof) => proofs.push(proof));
  classifyComposedSolanaSwaps(tx, owner, events, proofs);
  classifyGenericSolanaDexSwaps(tx, owner, events);
  return events;
}
