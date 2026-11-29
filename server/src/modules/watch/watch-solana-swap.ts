import { pumpAmmCommitMap } from "./watch-pumpswap-execution";
import type { SolanaSwapProof } from "./watch-solana-route-swap";
import type { CollectedEvent } from "./watch-adapter";
import type {
  SolanaInstruction as Instruction,
  SolanaTransaction,
} from "./watch-solana-types";
import {
  SOLANA_SYSTEM,
  SOLANA_TOKEN_PROGRAMS as TOKEN,
  WSOL,
  lamports,
  tokenAccountMap,
} from "./watch-solana-evidence";
import {
  instructionKey,
  tradeDetails,
  TradeDetailsEvidence,
} from "./watch-trade-details";

export const PUMP_AMM = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function dataBytes(data: string | undefined) {
  if (!data || data.length > 128) return null;
  let n = 0n;
  for (const c of data) {
    const digit = BASE58.indexOf(c);
    if (digit < 0) return null;
    n = n * 58n + BigInt(digit);
  }
  const hex = n
    .toString(16)
    .padStart(Math.ceil(n.toString(16).length / 2) * 2, "0");
  return Buffer.concat([
    Buffer.alloc(data.match(/^1*/)?.[0].length ?? 0),
    n ? Buffer.from(hex, "hex") : Buffer.alloc(0),
  ]);
}
type PumpAmmLayout = { mode: "buy" | "exactQuote" | "sell"; v2: boolean };
const LAYOUTS: Record<string, PumpAmmLayout> = {
  "66063d1201daebea": { mode: "buy", v2: false },
  c62e1552b4d9e870: { mode: "exactQuote", v2: false },
  "33e685a4017f83ad": { mode: "sell", v2: false },
  b817ee6167c5d33d: { mode: "buy", v2: true },
  c2ab1c46684d5b2f: { mode: "exactQuote", v2: true },
  "5df6823ce7e940b2": { mode: "sell", v2: true },
};
/** Layout verified against pump-fun/pump-public-docs/idl/pump_amm.json (2026-11-27).
 * Supports v1 (token programs at 11/12) and v2 (token programs at 9/10, system at 11).
 * Accounts 1=user signer, 3/4=mints, 5/6=user ATAs, 7/8=pool vaults, 16=self.
 */
export function classifyPumpSwaps(
  tx: SolanaTransaction,
  owner: string,
  events: CollectedEvent[],
  prove?: (proof: SolanaSwapProof) => void,
) {
  if (tx.meta?.err !== null) return;
  const message = tx.transaction.message;
  if (!message.accountKeys?.some((k) => k.pubkey === owner && k.signer)) return;
  const accountOf = tokenAccountMap(tx);
  const groups = tx.meta.innerInstructions ?? [];
  const all = [
    ...message.instructions,
    ...groups.flatMap((g) => g.instructions),
  ];
  const { nested, logsComplete } = pumpAmmCommitMap(tx);
  const evidence = new Map<string, Set<string>>();
  const nativeEvidence = new Map<CollectedEvent, Set<"BUY" | "SELL">>();
  const details = new TradeDetailsEvidence();
  const record = (mint: string, dir: string) => {
    const set = evidence.get(mint) ?? new Set<string>();
    set.add(dir);
    evidence.set(mint, set);
  };
  function inspect(i: Instruction, children: Instruction[], height: number) {
    if (
      i.programId !== PUMP_AMM ||
      (height > 1 && (!logsComplete || !nested.get(i)))
    )
      return;
    const a = i.accounts,
      bytes = dataBytes(i.data);
    if (!a || a.length < 17 || a[1] !== owner || a[16] !== PUMP_AMM || !bytes)
      return;
    const layout = LAYOUTS[bytes.subarray(0, 8).toString("hex")];
    if (!layout) return;
    const { mode, v2 } = layout,
      buy = mode !== "sell";
    if (buy ? ![24, 25].includes(bytes.length) : bytes.length !== 24) return;
    if (bytes.length === 25 && bytes[24] > 1) return;
    if (
      bytes.readBigUInt64LE(8) === 0n ||
      a[3] === a[4] ||
      a[5] === a[6] ||
      a[7] === a[8] ||
      (v2 && a[11] !== SOLANA_SYSTEM)
    )
      return;
    const progStart = v2 ? 9 : 11;
    for (const side of [0, 1]) {
      const user = accountOf(a[5 + side]);
      if (
        user?.owner !== owner ||
        user.mint !== a[3 + side] ||
        !TOKEN.has(a[progStart + side])
      )
        return;
    }
    const totals = [0n, 0n];
    let quoteFlow = 0n;
    for (const child of children) {
      if (child.stackHeight !== height + 1) continue;
      const info = child.parsed?.info;
      if (
        !info ||
        !["transfer", "transferChecked"].includes(child.parsed?.type ?? "")
      )
        continue;
      const raw = info.tokenAmount?.amount ?? info.amount;
      if (!raw || !/^\d+$/.test(raw)) continue;
      const value = BigInt(raw);
      for (const side of [0, 1]) {
        if (
          child.programId !== a[progStart + side] ||
          (info.mint && info.mint !== a[3 + side])
        )
          continue;
        const incoming = side === 0 ? buy : !buy;
        const source = a[(incoming ? 7 : 5) + side];
        const destination = a[(incoming ? 5 : 7) + side];
        if (
          info.source === source &&
          info.destination === destination &&
          source !== destination
        )
          totals[side] += value;
        if (
          side === 1 &&
          info.source !== info.destination &&
          (buy ? info.source === a[6] : info.destination === a[6])
        )
          quoteFlow += value;
      }
    }
    if (totals.some((v) => v <= 0n)) return;
    const quoteAmount = quoteFlow > totals[1] ? quoteFlow : totals[1];
    const first = bytes.readBigUInt64LE(8),
      second = bytes.readBigUInt64LE(16);
    if (mode === "buy" && (totals[0] !== first || quoteAmount > second)) return;
    if (mode === "exactQuote" && (quoteAmount > first || totals[0] < second))
      return;
    if (!buy && (totals[0] !== first || totals[1] < second)) return;
    prove?.({
      instruction: i,
      input: {
        mint: a[buy ? 4 : 3],
        account: a[buy ? 6 : 5],
        raw: buy ? quoteAmount : totals[0],
      },
      output: {
        mint: a[buy ? 3 : 4],
        account: a[buy ? 5 : 6],
        raw: buy ? totals[0] : quoteAmount,
      },
    });
    record(a[3], buy ? "BUY" : "SELL");
    record(a[4], buy ? "SELL" : "BUY");
    const id = `pumpswap:${instructionKey(tx, i)}`;
    for (const event of events) {
      if (!event.amountRaw) continue;
      for (const side of [0, 1])
        if (
          event.logIndex === `token:${a[3 + side]}` &&
          event.tokenAddress === a[3 + side]
        )
          details.record(
            event,
            tradeDetails(
              tx,
              id,
              a[3 + side],
              side === 0 ? totals[0] : quoteAmount,
              a[4 - side],
              side === 0 ? quoteAmount : totals[0],
            ),
          );
    }
    if (a[4] === WSOL && !events.some((e) => e.tokenAddress === WSOL)) {
      for (const ix of all) {
        const info = ix.parsed?.info;
        if (!info) continue;
        const isBuyFunding =
          buy &&
          ix.programId === SOLANA_SYSTEM &&
          ix.parsed?.type === "transfer" &&
          info.source === owner &&
          info.destination === a[6] &&
          lamports(info.lamports) !== null;
        const isSellClose =
          !buy &&
          TOKEN.has(ix.programId) &&
          ix.parsed?.type === "closeAccount" &&
          info.account === a[6] &&
          info.owner === owner &&
          info.destination === owner;
        if (!isBuyFunding && !isSellClose) continue;
        const key = `${isBuyFunding ? "native" : "native:close"}:${instructionKey(tx, ix)}`;
        const match = events.find(
          (e) =>
            e.logIndex === key &&
            e.tokenAddress === "native" &&
            e.amountRaw === (buy ? -quoteAmount : quoteAmount).toString(),
        );
        if (match) {
          const set = nativeEvidence.get(match) ?? new Set<"BUY" | "SELL">();
          set.add(buy ? "SELL" : "BUY");
          nativeEvidence.set(match, set);
          details.record(
            match,
            tradeDetails(tx, id, a[4], quoteAmount, a[3], totals[0]),
          );
        }
      }
    }
  }
  message.instructions.forEach((i, index) => {
    const inner = groups
      .filter((g) => g.index === index)
      .flatMap((g) => g.instructions);
    if (
      inner.some((c) => !Number.isInteger(c.stackHeight) || c.stackHeight! < 2)
    )
      return;
    inspect(i, inner, 1);
    inner.forEach((child, n) => {
      const height = child.stackHeight!;
      let end = n + 1;
      while (end < inner.length && inner[end].stackHeight! > height) end++;
      inspect(child, inner.slice(n + 1, end), height);
    });
  });
  for (const event of events) {
    const native = nativeEvidence.get(event);
    const directions = native ?? evidence.get(event.tokenAddress);
    if (
      (!native && event.logIndex !== `token:${event.tokenAddress}`) ||
      directions?.size !== 1 ||
      !event.amountRaw
    )
      continue;
    const direction = BigInt(event.amountRaw) > 0n ? "BUY" : "SELL";
    if (directions.has(direction)) {
      event.direction = direction;
      event.source = "SOLANA_RPC_PUMPSWAP_SWAP";
    }
  }
  details.apply("SOLANA_RPC_PUMPSWAP_SWAP");
}
