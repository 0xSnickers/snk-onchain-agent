import type {
  SolanaInstruction,
  SolanaTransaction,
} from "./watch-solana-types";

interface Frame {
  program: string;
  height: number;
  success: boolean;
  parent?: Frame;
}
/** Fail closed unless the entire RPC instruction trace matches complete runtime
 * invoke/completion logs. A successful child of a caught/rolled-back parent is
 * uncommitted. Only the runtime's exact lines count, never `Program log:` text.
 * ComputeBudget is a runtime builtin without invoke logs or child instructions.
 */
export function solanaExecutions(tx: SolanaTransaction) {
  if (tx.meta?.err !== null || !tx.meta.logMessages?.length) return null;
  const frames: Frame[] = [],
    stack: Frame[] = [];
  for (const line of tx.meta.logMessages) {
    if (/truncat/i.test(line) && !line.startsWith("Program log:")) return null;
    const invoke = line.match(
      /^Program ([1-9A-HJ-NP-Za-km-z]+) invoke \[(\d+)\]$/,
    );
    if (invoke) {
      const frame: Frame = {
        program: invoke[1],
        height: Number(invoke[2]),
        success: false,
        parent: stack.at(-1),
      };
      if (frame.height !== stack.length + 1) return null;
      frames.push(frame);
      stack.push(frame);
      continue;
    }
    const done = line.match(
      /^Program ([1-9A-HJ-NP-Za-km-z]+) (success|failed:.*)$/,
    );
    if (!done) continue;
    const frame = stack.pop();
    if (!frame || frame.program !== done[1]) return null;
    frame.success = done[2] === "success";
  }
  if (stack.length) return null;
  const groups = tx.meta.innerInstructions ?? [];
  const tops = tx.transaction.message.instructions;
  if (
    new Set(groups.map((g) => g.index)).size !== groups.length ||
    groups.some(
      (g) =>
        !Number.isInteger(g.index) || g.index < 0 || g.index >= tops.length,
    )
  )
    return null;
  const sequence: { i: SolanaInstruction; height: number }[] = [];
  for (const [index, i] of tops.entries()) {
    const inner = groups.find((g) => g.index === index)?.instructions ?? [];
    if (i.programId === "ComputeBudget111111111111111111111111111111") {
      if (inner.length) return null;
      continue;
    }
    sequence.push({ i, height: 1 });
    for (const child of inner) {
      if (!Number.isInteger(child.stackHeight) || child.stackHeight! < 2)
        return null;
      sequence.push({ i: child, height: child.stackHeight! });
    }
  }
  if (sequence.length !== frames.length) return null;
  const result = new Map<
    SolanaInstruction,
    { committed: boolean; children: SolanaInstruction[] }
  >();
  const parents: { i: SolanaInstruction; frame: Frame }[] = [];
  const committed = (f: Frame): boolean =>
    f.success && (!f.parent || committed(f.parent));
  for (const [n, { i, height }] of sequence.entries()) {
    const frame = frames[n];
    if (frame.program !== i.programId || frame.height !== height) return null;
    while (parents.length >= height) parents.pop();
    if (parents.length !== height - 1 || frame.parent !== parents.at(-1)?.frame)
      return null;
    const parent = parents.at(-1);
    if (parent) result.get(parent.i)!.children.push(i);
    result.set(i, { committed: committed(frame), children: [] });
    parents.push({ i, frame });
  }
  return result;
}
