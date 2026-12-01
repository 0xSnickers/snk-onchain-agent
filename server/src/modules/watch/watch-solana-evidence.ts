import type {
  SolanaInstruction,
  SolanaTransaction,
} from "./watch-solana-types";
import { solanaExecutions } from "./watch-solana-execution";

export const SOLANA_TOKEN_PROGRAMS = new Set([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
]);
export const SOLANA_SYSTEM = "11111111111111111111111111111111";
export const WSOL = "So11111111111111111111111111111111111111112";
export type Executions = NonNullable<ReturnType<typeof solanaExecutions>>;

export function tokenAccountMap(
  tx: SolanaTransaction,
  executions?: Executions | null,
) {
  const accounts = new Map<string, { owner: string; mint: string }>();
  const conflicts = new Set<string>();
  const register = (key: string, owner: string, mint: string) => {
    const old = accounts.get(key);
    if (old && (old.owner !== owner || old.mint !== mint)) conflicts.add(key);
    accounts.set(key, { owner, mint });
  };
  for (const b of [
    ...(tx.meta?.preTokenBalances ?? []),
    ...(tx.meta?.postTokenBalances ?? []),
  ]) {
    const key = tx.transaction.message.accountKeys?.[b.accountIndex]?.pubkey;
    if (key && b.owner) register(key, b.owner, b.mint);
  }
  const instructions = executions
    ? [...executions].filter(([, e]) => e.committed).map(([i]) => i)
    : [
        ...tx.transaction.message.instructions,
        ...(tx.meta?.innerInstructions ?? []).flatMap((g) => g.instructions),
      ];
  for (const i of instructions) {
    const info = i.parsed?.info;
    if (
      SOLANA_TOKEN_PROGRAMS.has(i.programId) &&
      [
        "initializeAccount",
        "initializeAccount2",
        "initializeAccount3",
      ].includes(i.parsed?.type ?? "") &&
      info?.account &&
      info.owner &&
      info.mint
    )
      register(info.account, info.owner, info.mint);
  }
  return (key: string | undefined) =>
    key && !conflicts.has(key) ? accounts.get(key) : undefined;
}
export function tokenAccountEvidence(
  tx: SolanaTransaction,
  executions: Executions,
) {
  const accountOf = tokenAccountMap(tx, executions);
  return (key: string, owner: string | undefined, mint?: string) => {
    const account = accountOf(key);
    return (
      Boolean(account) &&
      (!mint || account?.mint === mint) &&
      (!owner || account?.owner === owner)
    );
  };
}

export function rawTokenAmount(i: SolanaInstruction) {
  const raw = i.parsed?.info?.tokenAmount?.amount ?? i.parsed?.info?.amount;
  return raw && /^\d{1,20}$/.test(raw) && BigInt(raw) <= 0xffffffffffffffffn
    ? BigInt(raw)
    : null;
}
export function lamports(value: number | undefined) {
  return Number.isSafeInteger(value) && value! >= 0 ? BigInt(value!) : null;
}
export function nativeBalance(
  tx: SolanaTransaction,
  account: string,
  post = false,
) {
  const keys = tx.transaction.message.accountKeys ?? [];
  if (keys.filter((k) => k.pubkey === account).length !== 1) return null;
  return lamports(
    (post ? tx.meta?.postBalances : tx.meta?.preBalances)?.[
      keys.findIndex((k) => k.pubkey === account)
    ],
  );
}
export function references(i: SolanaInstruction, key: string) {
  return (
    i.accounts?.includes(key) ||
    Object.values(i.parsed?.info ?? {}).includes(key)
  );
}
export function ancestors(i: SolanaInstruction, executions: Executions) {
  const result = new Set<SolanaInstruction>();
  let current = i;
  while (true) {
    const parent = [...executions].find(([, e]) =>
      e.children.includes(current),
    )?.[0];
    if (!parent) return result;
    result.add(parent);
    current = parent;
  }
}
