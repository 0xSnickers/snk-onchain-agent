import type { SolanaTransaction } from "../src/modules/watch/watch-solana-types";
import { PUMP_AMM } from "../src/modules/watch/watch-solana-swap";

export const tokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const owner = "fixture-owner",
  base = "fixture-base",
  quote = "fixture-quote";
export function base58(bytes: Buffer) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt("0x" + bytes.toString("hex")),
    encoded = "";
  while (n) {
    encoded = alphabet[Number(n % 58n)] + encoded;
    n /= 58n;
  }
  for (const byte of bytes) {
    if (byte) break;
    encoded = "1" + encoded;
  }
  return encoded;
}
/** Synthetic execution fixture, not a claim of a real trade.
 * Official IDL: pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA;
 * buy [102,6,61,18,1,218,235,234], sell [51,230,133,164,1,127,131,173].
 * First 17 account slots match pump-public-docs/idl/pump_amm.json, args=2 LE u64.
 */
export function pumpFixture(sell = false): SolanaTransaction {
  const accounts = [
    "pool",
    owner,
    "config",
    base,
    quote,
    "user-base",
    "user-quote",
    "pool-base",
    "pool-quote",
    "fee-owner",
    "fee-ata",
    tokenProgram,
    tokenProgram,
    "11111111111111111111111111111111",
    "ata-program",
    "event-authority",
    PUMP_AMM,
  ];
  const bytes = Buffer.alloc(sell ? 24 : 25);
  Buffer.from(
    sell
      ? [51, 230, 133, 164, 1, 127, 131, 173]
      : [102, 6, 61, 18, 1, 218, 235, 234],
  ).copy(bytes);
  bytes.writeBigUInt64LE(100n, 8);
  bytes.writeBigUInt64LE(200n, 16);
  const balance = (side: number, amount: number) => ({
    accountIndex: 5 + side,
    owner,
    mint: side ? quote : base,
    uiTokenAmount: { amount: String(amount), decimals: 6 },
  });
  const transfer = (side: number) => ({
    programId: tokenProgram,
    stackHeight: 2,
    parsed: {
      type: "transferChecked",
      info: {
        source: accounts[(side === 0 ? !sell : sell) ? 7 + side : 5 + side],
        destination:
          accounts[(side === 0 ? !sell : sell) ? 5 + side : 7 + side],
        mint: side ? quote : base,
        tokenAmount: { amount: side ? "200" : "100" },
      },
    },
  });
  return {
    blockTime: 1700000000,
    transaction: {
      message: {
        accountKeys: accounts.map((pubkey) => ({
          pubkey,
          signer: pubkey === owner,
        })),
        instructions: [{ programId: PUMP_AMM, accounts, data: base58(bytes) }],
      },
    },
    meta: {
      err: null,
      preTokenBalances: [
        balance(0, sell ? 100 : 0),
        balance(1, sell ? 0 : 200),
      ],
      postTokenBalances: [
        balance(0, sell ? 0 : 100),
        balance(1, sell ? 200 : 0),
      ],
      innerInstructions: [
        { index: 0, instructions: [transfer(0), transfer(1)] },
      ],
    },
  };
}
