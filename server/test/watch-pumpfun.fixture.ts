import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  SolanaInstruction,
  SolanaTransaction,
} from "../src/modules/watch/watch-solana-types";
import { PUMP_BONDING } from "../src/modules/watch/watch-pumpfun-swap";
import { base58, base, quote, owner, tokenProgram } from "./watch-swap.fixture";

export type BondingVariant =
  | "buy_v2"
  | "buy_v3"
  | "buy_exact_quote_in_v2"
  | "buy_exact_quote_in_v3"
  | "sell_v2"
  | "sell_v3";
interface IdlInstruction {
  name: string;
  discriminatorHex: string;
  args: unknown[];
  accounts: { name: string; address?: string; signer?: boolean }[];
}
export const bondingIdl = JSON.parse(
  readFileSync(
    join(__dirname, "fixtures/pump-bonding-curve-idl-excerpt.json"),
    "utf8",
  ),
) as {
  source: string;
  address: string;
  instructions: IdlInstruction[];
};
export const instructionIdl = (name: string) =>
  bondingIdl.instructions.find((i) => i.name === name)!;

/** Synthetic execution, NOT a real trade. Account ordering and discriminators are
 * read independently from the checked-in official pump.json excerpt; decoder's
 * hardcoded offsets must agree. args=two LE u64 + bool on buys, two u64 on sells.
 */
export function bondingFixture(
  variant: BondingVariant = "buy_v3",
): SolanaTransaction {
  const idl = instructionIdl(variant),
    sell = variant.startsWith("sell");
  const named: Record<string, string> = {
    base_mint: base,
    quote_mint: quote,
    base_token_program: tokenProgram,
    quote_token_program: tokenProgram,
    user: owner,
  };
  const accounts = idl.accounts.map(
    (a) => a.address ?? named[a.name] ?? a.name,
  );
  const bytes = Buffer.alloc(sell ? 24 : 25);
  Buffer.from(idl.discriminatorHex, "hex").copy(bytes);
  bytes.writeBigUInt64LE(variant.includes("exact_quote") ? 200n : 100n, 8);
  bytes.writeBigUInt64LE(variant.includes("exact_quote") ? 100n : 200n, 16);
  const transfer = (side: number): SolanaInstruction => {
    const incoming = side === 0 ? !sell : sell;
    const suffix = side ? "quote" : "base";
    return {
      programId: tokenProgram,
      stackHeight: 2,
      parsed: {
        type: "transferChecked",
        info: {
          source: `associated_${suffix}_${incoming ? "bonding_curve" : "user"}`,
          destination: `associated_${suffix}_${incoming ? "user" : "bonding_curve"}`,
          mint: side ? quote : base,
          tokenAmount: { amount: side ? "200" : "100" },
        },
      },
    };
  };
  const balance = (
    account: string,
    mint: string,
    who: string,
    amount: number,
  ) => ({
    accountIndex: accounts.indexOf(account),
    mint,
    owner: who,
    uiTokenAmount: { amount: String(amount), decimals: 6 },
  });
  const balances = (post: boolean) => [
    balance("associated_base_user", base, owner, post !== sell ? 100 : 0),
    balance("associated_quote_user", quote, owner, post !== sell ? 0 : 200),
    balance(
      "associated_base_bonding_curve",
      base,
      "bonding_curve",
      post ? (sell ? 1100 : 900) : 1000,
    ),
    balance(
      "associated_quote_bonding_curve",
      quote,
      "bonding_curve",
      post ? (sell ? 800 : 1200) : 1000,
    ),
  ];
  const tx: SolanaTransaction = {
    blockTime: 1700000000,
    transaction: {
      message: {
        accountKeys: accounts.map((pubkey) => ({
          pubkey,
          signer: pubkey === owner,
        })),
        instructions: [
          { programId: PUMP_BONDING, accounts, data: base58(bytes) },
        ],
      },
    },
    meta: {
      err: null,
      preTokenBalances: balances(false),
      postTokenBalances: balances(true),
      innerInstructions: [
        { index: 0, instructions: [transfer(0), transfer(1)] },
      ],
    },
  };
  refreshBondingLogs(tx);
  return tx;
}

/** Full runtime invoke/completion sequence, including child token invocations. */
export function refreshBondingLogs(tx: SolanaTransaction) {
  const lines: string[] = [],
    stack: string[] = [];
  for (const [index, top] of tx.transaction.message.instructions.entries()) {
    const sequence = [
      top,
      ...(tx.meta!.innerInstructions?.find((g) => g.index === index)
        ?.instructions ?? []),
    ];
    for (const [n, i] of sequence.entries()) {
      const height = n ? i.stackHeight! : 1;
      while (stack.length >= height)
        lines.push(`Program ${stack.pop()} success`);
      lines.push(`Program ${i.programId} invoke [${height}]`);
      stack.push(i.programId);
    }
    while (stack.length) lines.push(`Program ${stack.pop()} success`);
  }
  tx.meta!.logMessages = lines;
}

/** Inventory-shaped holder dividend: 11 fixed accounts + 7/8 holder pairs,
 * vec<u64> (68/76 bytes); observer is a non-signing remaining-account recipient.
 * The one-account, 104-byte Anchor event CPI is not a swap instruction.
 */
export function dividendFixture(
  count: 7 | 8 = 8,
  ownerSlot = 21,
): SolanaTransaction {
  const idl = instructionIdl("distribute_fee_to_holders");
  const accounts = idl.accounts.map((a) => a.address ?? a.name);
  accounts.push(...Array.from({ length: count * 2 }, (_, n) => `holder-${n}`));
  accounts[ownerSlot] = owner;
  accounts[ownerSlot + 1] = "holder-user-ata";
  const data = Buffer.alloc(12 + count * 8);
  Buffer.from(idl.discriminatorHex, "hex").copy(data);
  data.writeUInt32LE(count, 8);
  for (let n = 0; n < count; n++) data.writeBigUInt64LE(100n, 12 + n * 8);
  const eventData = Buffer.alloc(104);
  Buffer.from("e445a52e51cb9a1de3bed7ceb0b4a584", "hex").copy(eventData);
  const tx: SolanaTransaction = {
    blockTime: 1700000000,
    transaction: {
      message: {
        accountKeys: accounts.map((pubkey, n) => ({ pubkey, signer: n === 1 })),
        instructions: [
          { programId: PUMP_BONDING, accounts, data: base58(data) },
        ],
      },
    },
    meta: {
      err: null,
      preTokenBalances: [],
      postTokenBalances: [
        {
          accountIndex: ownerSlot + 1,
          owner,
          mint: quote,
          uiTokenAmount: { amount: "100", decimals: 6 },
        },
      ],
      innerInstructions: [
        {
          index: 0,
          instructions: [
            {
              programId: tokenProgram,
              stackHeight: 2,
              parsed: {
                type: "transferChecked",
                info: {
                  source: "holder_rewards_token_account",
                  destination: "holder-user-ata",
                  mint: quote,
                  tokenAmount: { amount: "100" },
                },
              },
            },
            {
              programId: PUMP_BONDING,
              stackHeight: 2,
              accounts: ["event_authority"],
              data: base58(eventData),
            },
          ],
        },
      ],
    },
  };
  refreshBondingLogs(tx);
  tx.meta!.logMessages!.splice(
    1,
    0,
    "Program log: Instruction: DistributeFeeToHolders",
  );
  return tx;
}
