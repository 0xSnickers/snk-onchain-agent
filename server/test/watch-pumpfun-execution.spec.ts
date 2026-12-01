import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import { PUMP_AMM } from "../src/modules/watch/watch-solana-swap";
import { base58, owner } from "./watch-swap.fixture";
import {
  bondingFixture,
  dividendFixture,
  refreshBondingLogs,
} from "./watch-pumpfun.fixture";

describe("bonding swap runtime trace completeness", () => {
  it("rejects an ancestor rollback caught by a successful outer caller", () => {
    const tx = bondingFixture(),
      swap = tx.transaction.message.instructions[0];
    const children = tx.meta!.innerInstructions![0].instructions;
    const parent = { programId: PUMP_AMM, stackHeight: 2 };
    swap.stackHeight = 3;
    children.forEach((i) => (i.stackHeight = 4));
    tx.transaction.message.instructions = [{ programId: PUMP_AMM }];
    tx.meta!.innerInstructions![0].instructions = [parent, swap, ...children];
    refreshBondingLogs(tx);
    const parse = () => parseSolana(tx, owner, "synthetic-nested");
    expect(parse().map((e) => e.direction)).toEqual(["BUY", "SELL"]);
    const logs = tx.meta!.logMessages!;
    const parentCompletion = logs.indexOf(`Program ${PUMP_AMM} success`);
    logs[parentCompletion] =
      `Program ${PUMP_AMM} failed: caught ancestor rollback`;
    expect(logs.at(-1)).toBe(`Program ${PUMP_AMM} success`);
    expect(parse().map((e) => e.direction)).toEqual(["TRANSFER", "TRANSFER"]);
  });
  it("accepts a runtime ComputeBudget prefix and ignores event CPI as supplemental data", () => {
    const tx = bondingFixture();
    tx.transaction.message.instructions.unshift({
      programId: "ComputeBudget111111111111111111111111111111",
    });
    tx.meta!.innerInstructions![0].index = 1;
    // ComputeBudget builtin has no invoke/completion log; swap trace stays intact.
    expect(
      parseSolana(tx, owner, "synthetic-budget").map((e) => e.direction),
    ).toEqual(["BUY", "SELL"]);
    tx.transaction.message.instructions.shift();
    tx.meta!.innerInstructions![0].index = 0;
    const event = dividendFixture().meta!.innerInstructions![0].instructions[1];
    tx.meta!.innerInstructions![0].instructions.push(event);
    refreshBondingLogs(tx);
    expect(
      parseSolana(tx, owner, "synthetic-event").map((e) => e.direction),
    ).toEqual(["BUY", "SELL"]);
    const data = Buffer.alloc(25);
    Buffer.from("bddb7fd34ee661ee", "hex").copy(data);
    tx.transaction.message.instructions[0].data = base58(data);
    expect(
      parseSolana(tx, owner, "synthetic-trade-event-only").map(
        (e) => e.direction,
      ),
    ).toEqual(["TRANSFER", "TRANSFER"]);
  });
  it("rejects ambiguous duplicate instruction groups, missing completion, and wrong runtime depth", () => {
    const parse = (tx: ReturnType<typeof bondingFixture>) =>
      parseSolana(tx, owner, "synthetic-invalid").map((e) => e.direction);
    const duplicate = bondingFixture();
    duplicate.meta!.innerInstructions!.push(
      duplicate.meta!.innerInstructions![0],
    );
    expect(parse(duplicate)).toEqual(["TRANSFER", "TRANSFER"]);
    const truncated = bondingFixture();
    truncated.meta!.logMessages!.push("Log truncated");
    expect(parse(truncated)).toEqual(["TRANSFER", "TRANSFER"]);
    const wrongDepth = bondingFixture();
    wrongDepth.meta!.logMessages![1] = wrongDepth.meta!.logMessages![1].replace(
      "[2]",
      "[3]",
    );
    expect(parse(wrongDepth)).toEqual(["TRANSFER", "TRANSFER"]);
  });
});
