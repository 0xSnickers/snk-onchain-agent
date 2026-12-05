import type {
  SolanaInstruction,
  SolanaTransaction,
} from "./watch-solana-types";
import { solanaExecutions } from "./watch-solana-execution";
import {
  SOLANA_SYSTEM,
  SOLANA_TOKEN_PROGRAMS,
  WSOL,
  nativeBalance,
  tokenAccountEvidence,
  rawTokenAmount,
  lamports,
  references,
  ancestors,
} from "./watch-solana-evidence";

/** Reconstruct a closed token account's lamports from its own balances and a
 * complete committed trace. Never use the wallet's balance difference or fee.
 * Unparsed leaf references, unknown mutations, repeated init/close and unsafe
 * integer balances disable this path; ordinary System transfers still survive.
 */
export function closedNativeFlows(tx: SolanaTransaction, owner: string) {
  const result = new Map<SolanaInstruction, bigint>();
  const executions = solanaExecutions(tx);
  if (!executions) return result;
  const valid = tokenAccountEvidence(tx, executions);
  const sequence = [...executions.keys()];
  for (const close of sequence) {
    const info = close.parsed?.info,
      account = info?.account;
    if (
      !executions.get(close)?.committed ||
      !SOLANA_TOKEN_PROGRAMS.has(close.programId) ||
      close.parsed?.type !== "closeAccount" ||
      !account ||
      account === owner ||
      info?.owner !== owner ||
      info.destination !== owner
    )
      continue;
    const pre = nativeBalance(tx, account),
      post = nativeBalance(tx, account, true);
    if (pre === null || post !== 0n) continue;
    const closes = sequence.filter(
      (i) =>
        SOLANA_TOKEN_PROGRAMS.has(i.programId) &&
        i.parsed?.type === "closeAccount" &&
        i.parsed.info?.account === account,
    );
    if (closes.length !== 1) continue;
    const initializations = sequence.filter(
      (i) =>
        SOLANA_TOKEN_PROGRAMS.has(i.programId) &&
        [
          "initializeAccount",
          "initializeAccount2",
          "initializeAccount3",
        ].includes(i.parsed?.type ?? "") &&
        i.parsed?.info?.account === account,
    );
    const wrapped = valid(account, owner, WSOL);
    // Ownership must be conflict-free even when a close authority is present.
    if (!valid(account, owner) || initializations.length > 1) continue;
    let balance = pre,
      safe = true;
    const funding: SolanaInstruction[] = [];
    const closeIndex = sequence.indexOf(close);
    // Ancestors merely forward token-owned accounts; actual Token/System
    // operations are accounted below. Other opaque references fail closed.
    const forwarding = new Set<SolanaInstruction>();
    for (const child of sequence)
      if (child.parsed && references(child, account))
        for (const parent of ancestors(child, executions))
          forwarding.add(parent);
    for (const [index, i] of sequence.entries()) {
      if (
        i === close ||
        !executions.get(i)?.committed ||
        !references(i, account)
      )
        continue;
      const p = i.parsed,
        v = p?.info;
      if (!p) {
        if (!forwarding.has(i)) safe = false;
        continue;
      }
      if (index > closeIndex || !v) {
        safe = false;
        continue;
      }
      if (
        i.programId === SOLANA_SYSTEM &&
        ["transfer", "createAccount"].includes(p.type ?? "")
      ) {
        const amount = lamports(v.lamports);
        const to = v.destination ?? v.newAccount;
        if (amount === null || (v.source !== account && to !== account)) {
          safe = false;
          continue;
        }
        balance += to === account ? amount : -amount;
        if (p.type === "transfer" && v.source === owner && to === account)
          funding.push(i);
      } else if (
        i.programId === close.programId &&
        ["transfer", "transferChecked"].includes(p.type ?? "")
      ) {
        const amount = rawTokenAmount(i);
        if (
          amount === null ||
          (wrapped && v.mint && v.mint !== WSOL) ||
          (v.source !== account && v.destination !== account)
        ) {
          safe = false;
          continue;
        }
        // Only native-mint token transfers move the account's lamports.
        if (wrapped) balance += (v.source === account ? -1n : 1n) * amount;
      } else if (
        (i.programId === SOLANA_SYSTEM &&
          ["allocate", "assign"].includes(p.type ?? "")) ||
        (i.programId === close.programId &&
          [
            "initializeAccount",
            "initializeAccount2",
            "initializeAccount3",
            "initializeImmutableOwner",
            "syncNative",
          ].includes(p.type ?? ""))
      ) {
        if (v.account !== account) safe = false;
      } else safe = false;
      if (balance < 0n) safe = false;
    }
    if (!safe || balance <= 0n) continue;
    // Only newly initialized WSOL accounts qualify for wrap cancellation.
    // Preserve consumed input (e.g. Jupiter); cancel at most the proven refund.
    let refund = balance;
    if (
      wrapped &&
      pre === 0n &&
      initializations.length === 1 &&
      sequence.indexOf(initializations[0]) < closeIndex
    ) {
      for (const i of funding) {
        const amount = lamports(i.parsed!.info!.lamports)!;
        const cancelled = amount < refund ? amount : refund;
        result.set(i, -amount + cancelled);
        refund -= cancelled;
      }
    }
    result.set(close, refund);
  }
  return result;
}
