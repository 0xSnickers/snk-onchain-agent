import type {
  SolanaInstruction as Instruction,
  SolanaTransaction,
} from "./watch-solana-types";
import { PUMP_AMM } from "./watch-solana-swap";

export function pumpAmmCommitMap(tx: SolanaTransaction) {
  const message = tx.transaction.message;
  const groups = tx.meta?.innerInstructions ?? [];
  type Frame = {
    program: string;
    height: number;
    success: boolean;
    parent?: Frame;
  };
  const frames: Frame[] = [],
    stack: Frame[] = [];
  let validLogs = true;
  for (const line of tx.meta?.logMessages ?? []) {
    const invoke = line.match(
      /^Program ([1-9A-HJ-NP-Za-km-z]+) invoke \[([0-9]+)\]$/,
    );
    if (invoke) {
      const frame: Frame = {
        program: invoke[1],
        height: Number(invoke[2]),
        success: false,
        parent: stack.at(-1),
      };
      if (frame.height !== stack.length + 1) validLogs = false;
      stack.push(frame);
      if (frame.program === PUMP_AMM) frames.push(frame);
      continue;
    }
    const done = line.match(
      /^Program ([1-9A-HJ-NP-Za-km-z]+) (success|failed:.*)$/,
    );
    if (!done) continue;
    const frame = stack.pop();
    if (!frame || frame.program !== done[1]) validLogs = false;
    else frame.success = done[2] === "success";
  }
  const committed = (f?: Frame): boolean =>
    Boolean(f?.success && (!f.parent || committed(f.parent)));
  const invocations = frames.map((f) => ({
    height: f.height,
    success: validLogs && !stack.length && committed(f),
  }));
  const nested = new Map<Instruction, boolean>();
  let idx = 0;
  for (const [index, top] of message.instructions.entries()) {
    const seq = [
      top,
      ...groups.filter((g) => g.index === index).flatMap((g) => g.instructions),
    ];
    for (const i of seq)
      if (i.programId === PUMP_AMM) {
        const res = invocations[idx++];
        nested.set(
          i,
          Boolean(
            res?.success && res.height === (i === top ? 1 : i.stackHeight),
          ),
        );
      }
  }
  return { nested, logsComplete: idx === invocations.length };
}
