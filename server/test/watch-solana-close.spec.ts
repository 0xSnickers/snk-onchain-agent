import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import { todayFixture, todayOwner } from "./watch-today.fixture";
import { refreshBondingLogs } from "./watch-pumpfun.fixture";
import { closedNativeFlows } from "../src/modules/watch/watch-solana-close";
import {
  SOLANA_SYSTEM,
  SOLANA_TOKEN_PROGRAMS,
} from "../src/modules/watch/watch-solana-evidence";
import type { SolanaTransaction } from "../src/modules/watch/watch-solana-types";
const token = [...SOLANA_TOKEN_PROGRAMS][0];
const native = (tx: SolanaTransaction) =>
  parseSolana(tx, todayOwner, "fixture").filter(
    (e) => e.tokenAddress === "native",
  );
describe("future closed native account accounting", () => {
  it.each(["buy", "sell"] as const)(
    "nets the real %s wrap and rent funding with the proven close refund",
    (name) => {
      const { tx } = todayFixture(name),
        flows = closedNativeFlows(tx, todayOwner);
      const close = [...flows.keys()].find(
        (i) => i.parsed?.type === "closeAccount",
      )!;
      expect(close).toBeDefined();
      expect(flows.get(close)).toBe(0n);
      expect([...flows.values()].every((v) => v === 0n)).toBe(true);
      const events = native(tx);
      expect(
        events.some((e) => e.counterparty === close.parsed!.info!.account),
      ).toBe(false);
      expect(events.reduce((n, e) => n + BigInt(e.amountRaw!), 0n)).toBe(
        name === "buy" ? -5010000000n : 5202105866n,
      );
      // The sell credit is now independently authenticated by Pump self-CPI;
      // fees and wallet balance deltas still do not supply flow evidence.
      expect(events.some((e) => e.direction === "BUY")).toBe(name === "sell");
    },
  );
  it("does not cancel Jupiter input: its close destination is the other fee payer", () => {
    const { tx } = todayFixture("jupiter");
    expect(closedNativeFlows(tx, todayOwner).size).toBe(0);
    expect(native(tx).map((e) => e.amountRaw)).toEqual(["-177467301762"]);
  });
  it.each([
    "noBalances",
    "unsafe",
    "wrongOwner",
    "wrongDestination",
    "missingClose",
    "unknownMutation",
    "doubleClose",
    "failedClose",
  ])(
    "preserves existing System transfers when close proof is missing: %s",
    (variant) => {
      const { tx } = todayFixture("sell"),
        inner = tx.meta!.innerInstructions![0].instructions;
      const close = inner.find((i) => i.parsed?.type === "closeAccount")!;
      if (variant === "noBalances") delete tx.meta!.preBalances;
      if (variant === "unsafe")
        tx.meta!.preBalances!.fill(Number.MAX_SAFE_INTEGER + 1);
      if (variant === "wrongOwner") close.parsed!.info!.owner = "other";
      if (variant === "wrongDestination")
        close.parsed!.info!.destination = "other";
      if (variant === "missingClose") inner.splice(inner.indexOf(close), 1);
      if (variant === "unknownMutation")
        tx.transaction.message.instructions.push({
          programId: token,
          accounts: [close.parsed!.info!.account!],
        });
      if (variant === "doubleClose") inner.push(structuredClone(close));
      refreshBondingLogs(tx);
      if (variant === "failedClose")
        tx.meta!.logMessages = tx.meta!.logMessages!.map((l) =>
          l === `Program ${token} success`
            ? `Program ${token} failed: caught failure`
            : l,
        );
      expect(closedNativeFlows(tx, todayOwner).size).toBe(0);
      expect(native(tx).reduce((n, e) => n + BigInt(e.amountRaw!), 0n)).toBe(
        -5328889372n,
      );
    },
  );
  it("credits proven existing closed token account lamports and keeps them TRANSFER", () => {
    const tx: SolanaTransaction = {
      blockTime: 1700000000,
      transaction: {
        message: {
          accountKeys: [
            { pubkey: todayOwner, signer: true },
            { pubkey: "ata", signer: false },
          ],
          instructions: [
            {
              programId: token,
              parsed: {
                type: "closeAccount",
                info: {
                  account: "ata",
                  destination: todayOwner,
                  owner: todayOwner,
                },
              },
            },
          ],
        },
      },
      meta: {
        err: null,
        preBalances: [9999, 1488440],
        postBalances: [0, 0],
        preTokenBalances: [
          {
            accountIndex: 1,
            owner: todayOwner,
            mint: "base",
            uiTokenAmount: { amount: "0", decimals: 6 },
          },
        ],
        postTokenBalances: [],
        innerInstructions: [],
      },
    };
    refreshBondingLogs(tx);
    expect(native(tx)).toEqual([
      expect.objectContaining({
        logIndex: "native:close:0",
        amountRaw: "1488440",
        direction: "TRANSFER",
        source: "SOLANA_RPC_TOKEN_CLOSE",
      }),
    ]);
    tx.transaction.message.instructions.push({
      programId: SOLANA_SYSTEM,
      parsed: {
        type: "transfer",
        info: { source: todayOwner, destination: "unrelated", lamports: 50 },
      },
    });
    refreshBondingLogs(tx);
    expect(native(tx).map((e) => e.amountRaw)).toEqual(["1488440", "-50"]);
  });
  it("credits explicitly funded new Token-2022 account close and rejects conflicting ownership", () => {
    const programId = [...SOLANA_TOKEN_PROGRAMS][1];
    const tx: SolanaTransaction = {
      blockTime: 1700000000,
      transaction: {
        message: {
          accountKeys: [
            { pubkey: todayOwner, signer: true },
            { pubkey: "ata", signer: false },
          ],
          instructions: [
            {
              programId: SOLANA_SYSTEM,
              parsed: {
                type: "createAccount",
                info: {
                  source: "payer",
                  newAccount: "ata",
                  owner: programId,
                  lamports: 1513840,
                },
              },
            },
            {
              programId,
              parsed: {
                type: "initializeAccount3",
                info: { account: "ata", owner: todayOwner, mint: "base" },
              },
            },
            {
              programId,
              parsed: {
                type: "closeAccount",
                info: {
                  account: "ata",
                  owner: todayOwner,
                  destination: todayOwner,
                },
              },
            },
          ],
        },
      },
      meta: {
        err: null,
        preBalances: [0, 0],
        postBalances: [0, 0],
        preTokenBalances: [],
        postTokenBalances: [],
        innerInstructions: [],
      },
    };
    refreshBondingLogs(tx);
    expect(native(tx)).toEqual([
      expect.objectContaining({
        amountRaw: "1513840",
        direction: "TRANSFER",
        source: "SOLANA_RPC_TOKEN_CLOSE",
      }),
    ]);
    tx.meta!.preTokenBalances!.push({
      accountIndex: 1,
      owner: "other",
      mint: "base",
      uiTokenAmount: { amount: "0", decimals: 6 },
    });
    expect(native(tx)).toEqual([]);
  });
});
