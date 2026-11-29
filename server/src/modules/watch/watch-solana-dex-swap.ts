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
  rawTokenAmount,
  tokenAccountMap,
} from "./watch-solana-evidence";
import {
  instructionKey,
  tradeDetails,
  TradeDetailsEvidence,
} from "./watch-trade-details";
import {
  SOLANA_DEX_PROGRAMS,
  isNonStrictAmmProgram,
  isStrictDecoderOnly,
  isStrictJupiterOnly,
} from "./watch-solana-dex-programs";

/** Layer-2 universal Solana DEX swap classifier backed by committed CPI transfers.
 * Runs only when dedicated Pump/Jupiter-RouteV2 decoders did not already classify
 * the transaction, and never overrides a rejected strict Pump/RouteV2 instruction.
 */
export function classifyGenericSolanaDexSwaps(
  tx: SolanaTransaction,
  owner: string,
  events: CollectedEvent[],
) {
  if (
    events.some((e) => e.direction === "BUY" || e.direction === "SELL") ||
    tx.meta?.err !== null ||
    !tx.transaction.message.accountKeys?.some(
      (k) => k.pubkey === owner && k.signer,
    )
  )
    return;
  const executions = solanaExecutions(tx);
  if (!executions) return;
  const all = [...executions.keys()];
  if (all.some(isStrictJupiterOnly)) return;
  const hasMultiHopAmm = all.some(
    (i) => executions.get(i)?.committed && isNonStrictAmmProgram(i),
  );
  if (all.some(isStrictDecoderOnly) && !hasMultiHopAmm) return;

  const accountOf = tokenAccountMap(tx, executions);
  const isEligibleDex = (i: SolanaInstruction) =>
    Boolean(
      executions.get(i)?.committed &&
        SOLANA_DEX_PROGRAMS.has(i.programId) &&
        !isStrictDecoderOnly(i),
    );
  const parents = new Map<SolanaInstruction, SolanaInstruction>();
  for (const [p, e] of executions)
    for (const c of e.children) parents.set(c, p);
  const hasEligibleAncestor = (i: SolanaInstruction) => {
    for (let cur = parents.get(i); cur; cur = parents.get(cur))
      if (isEligibleDex(cur)) return true;
    return false;
  };
  const roots = all.filter((i) => isEligibleDex(i) && !hasEligibleAncestor(i));
  if (!roots.length) return;

  const evidence = new Map<CollectedEvent, Set<"BUY" | "SELL">>();
  const details = new TradeDetailsEvidence();
  const record = (e: CollectedEvent, dir: "BUY" | "SELL") => {
    const set = evidence.get(e) ?? new Set<"BUY" | "SELL">();
    set.add(dir);
    evidence.set(e, set);
  };

  for (const root of roots) {
    const flows = new Map<string, { in: bigint; out: bigint }>();
    const outAccts = new Map<string, Set<string>>();
    const inAccts = new Map<string, Set<string>>();
    const outNative = new Set<SolanaInstruction>();
    const inNative = new Set<SolanaInstruction>();
    const bump = (
      mint: string,
      side: "in" | "out",
      amount: bigint,
      acct: string,
    ) => {
      const f = flows.get(mint) ?? { in: 0n, out: 0n };
      f[side] += amount;
      flows.set(mint, f);
      const map = side === "in" ? inAccts : outAccts;
      const set = map.get(mint) ?? new Set<string>();
      set.add(acct);
      map.set(mint, set);
    };
    const walk = (i: SolanaInstruction) => {
      const e = executions.get(i);
      if (!e?.committed) return;
      const info = i.parsed?.info;
      if (
        info &&
        SOLANA_TOKEN_PROGRAMS.has(i.programId) &&
        ["transfer", "transferChecked"].includes(i.parsed?.type ?? "") &&
        info.source &&
        info.destination &&
        info.source !== info.destination
      ) {
        const amount = rawTokenAmount(i);
        const src = accountOf(info.source);
        const dst = accountOf(info.destination);
        const mint = info.mint ?? src?.mint ?? dst?.mint;
        if (
          amount !== null &&
          amount > 0n &&
          mint &&
          (!src || src.mint === mint) &&
          (!dst || dst.mint === mint)
        ) {
          if (src?.owner === owner && dst?.owner !== owner)
            bump(mint, "out", amount, info.source);
          else if (dst?.owner === owner && src?.owner !== owner)
            bump(mint, "in", amount, info.destination);
        }
      } else if (
        info &&
        i.programId === SOLANA_SYSTEM &&
        i.parsed?.type === "transfer" &&
        info.source &&
        info.destination &&
        info.source !== info.destination
      ) {
        const value = lamports(info.lamports);
        if (value !== null && value > 0n) {
          const dstWsol =
            accountOf(info.destination)?.owner === owner &&
            accountOf(info.destination)?.mint === WSOL;
          const srcWsol =
            accountOf(info.source)?.owner === owner &&
            accountOf(info.source)?.mint === WSOL;
          if (info.source === owner && !dstWsol) {
            bump("native", "out", value, info.destination);
            outNative.add(i);
          } else if (info.destination === owner && !srcWsol) {
            bump("native", "in", value, info.source);
            inNative.add(i);
          }
        }
      }
      e.children.forEach(walk);
    };
    walk(root);
    if (flows.has(WSOL) && flows.has("native")) flows.delete("native");

    const bought: { mint: string; amount: bigint }[] = [];
    const sold: { mint: string; amount: bigint }[] = [];
    for (const [mint, f] of flows) {
      const net = f.in - f.out;
      if (net > 0n) bought.push({ mint, amount: net });
      else if (net < 0n) sold.push({ mint, amount: -net });
    }
    if (!bought.length || !sold.length) continue;

    const findLeg = (
      mint: string,
      dir: "BUY" | "SELL",
      amount: bigint,
    ): CollectedEvent | undefined => {
      if (mint === "native") {
        const set = dir === "SELL" ? outNative : inNative;
        if (set.size !== 1) return undefined;
        const key = `native:${instructionKey(tx, [...set][0])}`;
        return events.find(
          (e) =>
            e.logIndex === key &&
            e.tokenAddress === "native" &&
            e.amountRaw === (dir === "SELL" ? -amount : amount).toString(),
        );
      }
      const tokenEvent = events.find(
        (e) =>
          e.logIndex === `token:${mint}` &&
          e.tokenAddress === mint &&
          e.amountRaw &&
          (BigInt(e.amountRaw) > 0n ? "BUY" : "SELL") === dir,
      );
      if (tokenEvent) return tokenEvent;
      if (mint !== WSOL || events.some((e) => e.tokenAddress === WSOL))
        return undefined;
      const targets = (dir === "SELL" ? outAccts : inAccts).get(WSOL);
      if (!targets?.size) return undefined;
      for (const [ix, ex] of executions) {
        const info = ix.parsed?.info;
        if (!ex.committed || !info) continue;
        if (
          dir === "SELL" &&
          ix.programId === SOLANA_SYSTEM &&
          ix.parsed?.type === "transfer" &&
          info.source === owner &&
          info.destination &&
          targets.has(info.destination) &&
          lamports(info.lamports) !== null
        ) {
          const match = events.find(
            (e) =>
              e.logIndex === `native:${instructionKey(tx, ix)}` &&
              e.tokenAddress === "native" &&
              e.amountRaw === (-amount).toString(),
          );
          if (match) return match;
        }
        if (
          dir === "BUY" &&
          SOLANA_TOKEN_PROGRAMS.has(ix.programId) &&
          ix.parsed?.type === "closeAccount" &&
          info.owner === owner &&
          info.destination === owner &&
          info.account &&
          targets.has(info.account)
        ) {
          const match = events.find(
            (e) =>
              e.logIndex === `native:close:${instructionKey(tx, ix)}` &&
              e.tokenAddress === "native" &&
              e.amountRaw === amount.toString(),
          );
          if (match) return match;
        }
      }
      return undefined;
    };

    const boughtPairs = bought.map((b) => ({
      ...b,
      event: findLeg(b.mint, "BUY", b.amount),
    }));
    const soldPairs = sold.map((s) => ({
      ...s,
      event: findLeg(s.mint, "SELL", s.amount),
    }));
    if (!boughtPairs.some((p) => p.event) && !soldPairs.some((p) => p.event))
      continue;
    for (const p of boughtPairs) if (p.event) record(p.event, "BUY");
    for (const p of soldPairs) if (p.event) record(p.event, "SELL");
    if (boughtPairs.length === 1 && soldPairs.length === 1) {
      const [b, s] = [boughtPairs[0], soldPairs[0]];
      const id = `dex:${instructionKey(tx, root)}`;
      if (b.event)
        details.record(
          b.event,
          tradeDetails(tx, id, b.mint, b.amount, s.mint, s.amount),
        );
      if (s.event)
        details.record(
          s.event,
          tradeDetails(tx, id, s.mint, s.amount, b.mint, b.amount),
        );
    }
  }

  for (const [event, dirs] of evidence) {
    if (event.direction !== "TRANSFER" || dirs.size !== 1 || !event.amountRaw)
      continue;
    const dir = BigInt(event.amountRaw) > 0n ? "BUY" : "SELL";
    if (dirs.has(dir)) {
      event.direction = dir;
      event.source = "SOLANA_RPC_DEX_SWAP";
    }
  }
  details.apply("SOLANA_RPC_DEX_SWAP");
}
