import type { CollectedEvent } from "./watch-adapter";
import {
  pumpNativeSell,
  exclusiveCurveDebit,
  matchingPumpNative,
} from "./watch-pump-native";
import { TradeDetailsEvidence } from "./watch-trade-details";
import { recordPumpTradeDetails } from "./watch-pump-trade-details";
import type { SolanaTransaction } from "./watch-solana-types";
import { solanaExecutions } from "./watch-solana-execution";
import {
  tokenAccountEvidence,
  SOLANA_TOKEN_PROGRAMS as TOKEN,
  SOLANA_SYSTEM as SYSTEM,
  WSOL,
  lamports,
} from "./watch-solana-evidence";

export const PUMP_BONDING = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
const ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const FEE = "pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ";
export function pumpfunData(data?: string) {
  if (!data || data.length > 256) return null;
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = 0n;
  for (const c of data) {
    const digit = alphabet.indexOf(c);
    if (digit < 0) return null;
    n = n * 58n + BigInt(digit);
  }
  let hex = n.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  return Buffer.concat([
    Buffer.alloc(data.match(/^1*/)?.[0].length ?? 0),
    n ? Buffer.from(hex, "hex") : Buffer.alloc(0),
  ]);
}
type Mode = "buy" | "exactQuote" | "sell";
const LAYOUTS: Record<string, { mode: Mode; v3: boolean }> = {
  b817ee6167c5d33d: { mode: "buy", v3: false },
  "07051dc4f5176550": { mode: "buy", v3: true },
  c2ab1c46684d5b2f: { mode: "exactQuote", v3: false },
  e1f7501ed5b38488: { mode: "exactQuote", v3: true },
  "5df6823ce7e940b2": { mode: "sell", v3: false },
  "1c92de7726c469d5": { mode: "sell", v3: true },
};
/** Official https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json
 * (excerpt under test/fixtures, 2026-11-27). Discriminators are enumerated above.
 * All v2/v3: slots 1/2=mints, 3/4=token programs. v2: curve=10,
 * curve ATAs=11/12, user signer=13, user ATAs=14/15; v3: 5,6/7,8,9/10.
 * v2 buy/exact: self=26, system=24, fee=23; sell: self=25, system=23,
 * fee=22; v3: self=16, system=14. v2 ATA program=5.
 * Data: two LE u64s after the 8-byte discriminator, sell=24 bytes;
 * buys=25 bytes (OptionBool is a one-bool struct, not Borsh Option).
 * Fixed-base buys require partial_fill=false; exactQuote accepts either boolean.
 * Classic SOL variants, fee distribution
 * (623691610246ad2b), and Anchor event CPI (e445a52e51cb9a1d) are NOT evidence.
 * Require committed direct base CPI and SPL/native quote proof. Native sell debit
 * attribution requires exclusive curve references or authenticated self-CPI/event proof.
 * No TradeEvent or owner native balance/gas/rent inference.
 */
export function classifyPumpfunSwaps(
  tx: SolanaTransaction,
  owner: string,
  events: CollectedEvent[],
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
  const validAccount = tokenAccountEvidence(tx, executions);
  const evidence = new Map<string, Set<"BUY" | "SELL">>();
  const eligible = new Set<string>();
  const details = new TradeDetailsEvidence();
  const nativeEvidence = new Map<CollectedEvent, Set<"BUY" | "SELL">>();
  for (const [i, execution] of executions) {
    if (i.programId !== PUMP_BONDING || !execution.committed) continue;
    const bytes = pumpfunData(i.data),
      a = i.accounts;
    if (!bytes || !a) continue;
    const layout = LAYOUTS[bytes.subarray(0, 8).toString("hex")];
    if (!layout) continue;
    const { mode, v3 } = layout,
      buy = mode !== "sell";
    if (
      (buy ? (v3 ? bytes.length !== 25 : ![24, 25].includes(bytes.length)) : bytes.length !== 24) ||
      (buy &&
        bytes.length === 25 &&
        (bytes[24] > 1 || (mode === "buy" && bytes[24] !== 0)))
    )
      continue;
    const self = v3 ? 16 : buy ? 26 : 25;
    const system = v3 ? 14 : buy ? 24 : 23;
    const curve = v3 ? 5 : 10,
      user = v3 ? 8 : 13;
    if (
      a.length < self + 1 ||
      a[self] !== PUMP_BONDING ||
      a[system] !== SYSTEM ||
      (!v3 && (a[5] !== ATA || a[buy ? 23 : 22] !== FEE)) ||
      a[user] !== owner ||
      a[curve] === owner ||
      a[1] === a[2] ||
      !TOKEN.has(a[3]) ||
      !TOKEN.has(a[4])
    )
      continue;
    const tokenAccounts = [
      a[curve + 1],
      a[curve + 2],
      a[user + 1],
      a[user + 2],
    ];
    const validBase =
      tokenAccounts[0] !== tokenAccounts[2] &&
      validAccount(tokenAccounts[0], a[curve], a[1]) &&
      validAccount(tokenAccounts[2], owner, a[1]);
    if (!validBase) continue;
    const validSpl =
      new Set(tokenAccounts).size === 4 &&
      tokenAccounts.every((key, n) =>
        validAccount(key, n < 2 ? a[curve] : owner, a[1 + (n % 2)]),
      );
    const totals = [0n, 0n];
    let quoteFlow = 0n,
      nativeFlow = 0n;
    for (const child of execution.children) {
      if (
        !executions.get(child)?.committed ||
        !["transfer", "transferChecked"].includes(child.parsed?.type ?? "")
      )
        continue;
      const info = child.parsed?.info;
      if (
        buy &&
        a[2] === WSOL &&
        child.programId === SYSTEM &&
        child.parsed?.type === "transfer" &&
        info?.source === owner &&
        info.destination === a[curve]
      ) {
        const value = lamports(info.lamports);
        if (value !== null) nativeFlow += value;
      }
      const raw = info?.tokenAmount?.amount ?? info?.amount;
      if (
        !info ||
        !raw ||
        !/^\d{1,20}$/.test(raw) ||
        BigInt(raw) > 0xffffffffffffffffn
      )
        continue;
      for (const side of [0, 1]) {
        if (
          child.programId !== a[3 + side] ||
          (info.mint && info.mint !== a[1 + side])
        )
          continue;
        const incoming = side === 0 ? buy : !buy;
        const from = a[(incoming ? curve : user) + 1 + side];
        const to = a[(incoming ? user : curve) + 1 + side];
        if (info.source === from && info.destination === to)
          totals[side] += BigInt(raw);
        // Include direct quote fees in the user's input budget. Never borrow
        // transfers to/from unrelated user accounts as the required curve leg.
        if (
          side === 1 &&
          info.source !== info.destination &&
          (buy ? info.source === a[user + 2] : info.destination === a[user + 2])
        )
          quoteFlow += BigInt(raw);
      }
    }
    const sellProof = !buy && v3 ? pumpNativeSell(tx, i, executions) : null;
    if (sellProof) nativeFlow = sellProof.net;
    if (!buy && !sellProof && a[2] === WSOL)
      nativeFlow = exclusiveCurveDebit(tx, i, a[curve], executions) ?? 0n;
    const nativeQuote = a[2] === WSOL && nativeFlow > 0n;
    if (nativeQuote) {
      totals[1] = nativeFlow;
      quoteFlow = nativeFlow;
    } else if (!validSpl) continue;
    const first = bytes.readBigUInt64LE(8),
      second = bytes.readBigUInt64LE(16);
    if (
      !first ||
      (sellProof && sellProof.base !== totals[0]) ||
      totals.some((amount) => amount <= 0n) ||
      (mode === "buy" && (totals[0] !== first || quoteFlow > second)) ||
      (mode === "exactQuote" && (quoteFlow > first || totals[0] < second)) ||
      (mode === "sell" && (totals[0] !== first || totals[1] < second))
    )
      continue;
    const directions = buy
      ? (["BUY", "SELL"] as const)
      : (["SELL", "BUY"] as const);
    const consistent = directions.every(
      (direction, side) =>
        (nativeQuote && side === 1) ||
        events.some(
          (e) =>
            e.logIndex === `token:${a[1 + side]}` &&
            e.tokenAddress === a[1 + side] &&
            e.amountRaw &&
            (BigInt(e.amountRaw) > 0n ? "BUY" : "SELL") === direction,
        ),
    );
    if (nativeQuote && consistent)
      for (const e of events) {
        // Only the actual curve-directed System CPI identity can upgrade. Equal
        // sized sibling wraps/tips are insufficient, even if their sign matches.
        const matching = matchingPumpNative(
          tx,
          i,
          e,
          a[curve],
          owner,
          buy,
          executions,
        );
        if (
          matching &&
          e.tokenAddress === "native" &&
          e.amountRaw === (buy ? -nativeFlow : nativeFlow).toString()
        ) {
          const set = nativeEvidence.get(e) ?? new Set<"BUY" | "SELL">();
          set.add(directions[1]);
          nativeEvidence.set(e, set);
        }
      }
    if (consistent)
      recordPumpTradeDetails({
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
      });
    for (const side of [0, 1]) {
      if (nativeQuote && side === 1) continue;
      if (consistent) eligible.add(a[1 + side]);
      const set = evidence.get(a[1 + side]) ?? new Set<"BUY" | "SELL">();
      set.add(directions[side]);
      evidence.set(a[1 + side], set);
    }
  }
  for (const e of events) {
    const native = nativeEvidence.get(e);
    const directions = native ?? evidence.get(e.tokenAddress ?? "");
    if (
      e.direction !== "TRANSFER" ||
      !e.amountRaw ||
      directions?.size !== 1 ||
      (!native &&
        (!eligible.has(e.tokenAddress ?? "") ||
          e.logIndex !== `token:${e.tokenAddress}`))
    )
      continue;
    const direction = BigInt(e.amountRaw) > 0n ? "BUY" : "SELL";
    if (directions.has(direction)) {
      e.direction = direction;
      e.source = "SOLANA_RPC_PUMPFUN_BONDING_SWAP";
    }
  }
  details.apply("SOLANA_RPC_PUMPFUN_BONDING_SWAP");
}
