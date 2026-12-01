import { closedNativeFlows } from "./watch-solana-close";
import type { CollectedEvent } from "./watch-adapter";
import { instructionKey } from "./watch-trade-details";
import { references, SOLANA_TOKEN_PROGRAMS } from "./watch-solana-evidence";
import { decodeBase58 } from "../market/token-address";
import type {
  SolanaInstruction,
  SolanaTransaction,
} from "./watch-solana-types";
import {
  nativeBalance,
  type Executions,
  SOLANA_SYSTEM,
  WSOL,
} from "./watch-solana-evidence";

const PUMP = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
// Official Pump __event_authority PDA; checked against the IDL and real CPI fixture.
const EVENT_AUTHORITY = "Ce6TQqeHC9p8KetsN6JsjHK7UTZk7nasjjnr7XxXp9F1";

/** Strict native SellV3 subset of official TradeEvent (IDL excerpt in fixtures).
 * This is a committed direct Pump self-CPI, never a Program log string or a
 * router's event. Full runtime trace, base token CPI and instruction limits are
 * independently verified by the caller. Cross-check event net with the explicit
 * subsequent wrap, curve debit and buyback recipient credit. No wallet delta.
 * Unsupported modes, shareholders, cashback, rewards, layouts fail closed.
 */
export function pumpNativeSell(
  tx: SolanaTransaction,
  swap: SolanaInstruction,
  executions: Executions,
) {
  const a = swap.accounts!;
  if (a.length !== 17 || a[2] !== WSOL || a[15] !== EVENT_AUTHORITY)
    return null;
  const children = executions.get(swap)!.children;
  const events = children.filter(
    (c) =>
      c.programId === PUMP &&
      c.accounts?.length === 1 &&
      c.accounts[0] === EVENT_AUTHORITY,
  );
  if (events.length !== 1 || !executions.get(events[0])?.committed) return null;
  const data = events[0].data;
  if (!data || data.length > 1024 || !/^[1-9A-HJ-NP-Za-km-z]+$/.test(data))
    return null;
  const b = decodeBase58(data);
  // Known stable prefix and two observed tail versions. New layouts need review.
  if (
    ![391, 399].includes(b.length) ||
    b.subarray(0, 16).toString("hex") !== "e445a52e51cb9a1dbddb7fd34ee661ee"
  )
    return null;
  // RPC blockTime is an estimated block production time, not the program Clock.
  // The committed self-CPI binds this event to the swap; timestamps do not.
  if (
    !b.subarray(16, 48).equals(decodeBase58(a[1])) ||
    b[64] !== 0 ||
    !b.subarray(65, 97).equals(decodeBase58(a[8])) ||
    b.readBigInt64LE(97) <= 0n ||
    b.readUInt32LE(266) !== 4 ||
    b.subarray(270, 274).toString() !== "sell" ||
    b[233] !== 0 ||
    b[274] !== 0 ||
    b.readUInt32LE(307) !== 0 ||
    !b.subarray(137, 169).equals(Buffer.alloc(32)) ||
    !b.subarray(311, 343).equals(Buffer.alloc(32)) ||
    b.readBigUInt64LE(283) !== 0n
  )
    return null;
  const gross = b.readBigUInt64LE(48),
    base = b.readBigUInt64LE(56);
  const fee = b.readBigUInt64LE(177),
    creatorFee = b.readBigUInt64LE(225),
    buyback = b.readBigUInt64LE(299),
    holderRewards = b.readBigUInt64LE(375);
  // Allow holder_rewards when zero or mirrored from creator_fee (exact lamport conservation verified below).
  if (holderRewards !== 0n && holderRewards !== creatorFee) return null;
  if (
    fee !== (gross * b.readBigUInt64LE(169) + 9999n) / 10000n ||
    creatorFee !== (gross * b.readBigUInt64LE(217) + 9999n) / 10000n ||
    buyback !== (fee * b.readBigUInt64LE(291)) / 10000n
  )
    return null;
  const net = gross - fee - creatorFee;
  if (
    net <= 0n ||
    gross !== b.readBigUInt64LE(343) ||
    buyback > fee ||
    b.readBigUInt64LE(169) > 10000n ||
    b.readBigUInt64LE(217) > 10000n ||
    b.readBigUInt64LE(291) > 10000n
  )
    return null;
  const curvePre = nativeBalance(tx, a[5]),
    curvePost = nativeBalance(tx, a[5], true);
  const feePre = nativeBalance(tx, a[13]),
    feePost = nativeBalance(tx, a[13], true);
  if (
    curvePre === null ||
    curvePost === null ||
    feePre === null ||
    feePost === null ||
    curvePre - curvePost !== net + buyback ||
    feePost - feePre !== buyback
  )
    return null;
  // A later router sibling wraps this exact received amount. It is corroboration,
  // not itself a BUY; do not relabel rent, wrap or tip instruction events.
  const sequence = [...executions.keys()],
    position = sequence.indexOf(swap);
  const wraps = sequence.filter(
    (c, n) =>
      n > position &&
      executions.get(c)?.committed &&
      c.programId === SOLANA_SYSTEM &&
      c.parsed?.type === "transfer" &&
      c.parsed.info?.source === a[8] &&
      c.parsed.info.destination &&
      Number.isSafeInteger(c.parsed.info.lamports) &&
      BigInt(c.parsed.info.lamports!) === net,
  );
  const closeFlows = closedNativeFlows(tx, a[8]);
  const validWrap = wraps.filter((c) => {
    const account = c.parsed!.info!.destination;
    const init = sequence.filter(
      (s) =>
        executions.get(s)?.committed &&
        s.programId === a[4] &&
        s.parsed?.type === "initializeAccount3" &&
        s.parsed.info?.account === account &&
        s.parsed.info?.owner === a[8] &&
        s.parsed.info?.mint === WSOL,
    );
    const close = sequence.filter(
      (s) =>
        executions.get(s)?.committed &&
        s.programId === a[4] &&
        s.parsed?.type === "closeAccount" &&
        s.parsed.info?.account === account &&
        s.parsed.info?.owner === a[8] &&
        s.parsed.info?.destination === a[8],
    );
    return (
      init.length === 1 &&
      close.length === 1 &&
      closeFlows.has(close[0]) &&
      sequence.indexOf(init[0]) < position &&
      sequence.indexOf(close[0]) > sequence.indexOf(c)
    );
  });
  return validWrap.length === 1 ? { base, net } : null;
}

/** The conservative legacy directional proof remains for isolated curves. */
export function exclusiveCurveDebit(
  tx: SolanaTransaction,
  swap: SolanaInstruction,
  curve: string,
  executions: Executions,
) {
  const children = executions.get(swap)!.children;
  if (
    ![...executions.keys()].every(
      (other) =>
        other === swap ||
        !references(other, curve) ||
        (children.includes(other) &&
          SOLANA_TOKEN_PROGRAMS.has(other.programId) &&
          other.parsed?.info?.authority === curve &&
          ![
            other.parsed.info.source,
            other.parsed.info.destination,
            other.parsed.info.account,
          ].includes(curve)),
    )
  )
    return null;
  const pre = nativeBalance(tx, curve),
    post = nativeBalance(tx, curve, true);
  return pre !== null && post !== null && pre > post ? pre - post : null;
}
export function matchingPumpNative(
  tx: SolanaTransaction,
  swap: SolanaInstruction,
  event: CollectedEvent,
  curve: string,
  owner: string,
  buy: boolean,
  executions: Executions,
) {
  return executions.get(swap)!.children.some((child) => {
    const info = child.parsed?.info;
    return (
      child.programId === SOLANA_SYSTEM &&
      child.parsed?.type === "transfer" &&
      executions.get(child)?.committed &&
      info?.source === (buy ? owner : curve) &&
      info.destination === (buy ? curve : owner) &&
      event.logIndex === `native:${instructionKey(tx, child)}`
    );
  });
}
