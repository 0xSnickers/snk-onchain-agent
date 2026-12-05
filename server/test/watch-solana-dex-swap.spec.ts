import type { Prisma } from "@prisma/client";
import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import type { SolanaTransaction } from "../src/modules/watch/watch-solana-types";
import { PUMP_AMM } from "../src/modules/watch/watch-solana-swap";
import { PUMP_BONDING, pumpfunData } from "../src/modules/watch/watch-pumpfun-swap";
import { JUPITER } from "../src/modules/watch/watch-jupiter-swap";
import { bondingFixture } from "./watch-pumpfun.fixture";
import { WSOL } from "../src/modules/watch/watch-solana-evidence";
import {
  isVerifiedWatchSwap,
  upgradeWatchSwaps,
} from "../src/modules/watch/watch-swap-upgrade";
import { decodeBase58 } from "../src/modules/market/token-address";
import { base58, owner as fixtureOwner } from "./watch-swap.fixture";
import { todayFixture, todayOwner } from "./watch-today.fixture";

const OWNER = "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6";
const TOKEN_A = "J2We8huLbXG4Ueij766B6Yzjg3Ktf2qH5zhaD3cDpump";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SPL = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const T22 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const SYS = "11111111111111111111111111111111";
const RAYDIUM_CLMM = "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK";
const METEORA_DLMM = "LBUZKhRxPF3XUpBCjp4YzTKgLssJqTDFJMakrZwE2vJ";
const PADRE = "term9YPb9mzAsABaqN71A4xdbxHmpBNZavpBiQKZzN3";

function pumpSwapV2Fixture(): SolanaTransaction {
  const data = Buffer.alloc(24);
  Buffer.from("c2ab1c46684d5b2f", "hex").copy(data, 0);
  data.writeBigUInt64LE(23400001n, 8);
  data.writeBigUInt64LE(1n, 16);
  return {
    blockTime: 1764212896,
    meta: {
      err: null,
      preBalances: [100_000_000, 0, 1_513_840, 10_000_000],
      postBalances: [65_358_636, 0, 1_513_840, 10_000_000],
      preTokenBalances: [
        {
          accountIndex: 2,
          mint: TOKEN_A,
          owner: OWNER,
          uiTokenAmount: { amount: "0", decimals: 6 },
        },
        {
          accountIndex: 3,
          mint: TOKEN_A,
          owner: "pool-auth",
          uiTokenAmount: { amount: "99999999999", decimals: 6 },
        },
      ],
      postTokenBalances: [
        {
          accountIndex: 2,
          mint: TOKEN_A,
          owner: OWNER,
          uiTokenAmount: { amount: "56727989149", decimals: 6 },
        },
        {
          accountIndex: 3,
          mint: TOKEN_A,
          owner: "pool-auth",
          uiTokenAmount: { amount: "43272010850", decimals: 6 },
        },
      ],
      innerInstructions: [
        {
          index: 0,
          instructions: [
            {
              programId: SYS,
              stackHeight: 2,
              parsed: {
                type: "transfer",
                info: { source: OWNER, destination: "wsol-tmp", lamports: 1488440 },
              },
            },
            {
              programId: SPL,
              stackHeight: 2,
              parsed: {
                type: "initializeAccount3",
                info: { account: "wsol-tmp", mint: WSOL, owner: OWNER },
              },
            },
            {
              programId: SYS,
              stackHeight: 2,
              parsed: {
                type: "transfer",
                info: { source: OWNER, destination: "wsol-tmp", lamports: 23636364 },
              },
            },
            {
              programId: PUMP_AMM,
              stackHeight: 2,
              data: base58(data),
              accounts: [
                "pool",
                OWNER,
                "global",
                TOKEN_A,
                WSOL,
                "user-base",
                "wsol-tmp",
                "pool-base",
                "pool-quote",
                T22,
                SPL,
                SYS,
                "r12",
                "r13",
                "fee-quote",
                "r15",
                PUMP_AMM,
              ],
            },
            {
              programId: T22,
              stackHeight: 3,
              parsed: {
                type: "transferChecked",
                info: {
                  source: "pool-base",
                  destination: "user-base",
                  mint: TOKEN_A,
                  tokenAmount: { amount: "56727989149", decimals: 6 },
                },
              },
            },
            {
              programId: SPL,
              stackHeight: 3,
              parsed: {
                type: "transferChecked",
                info: {
                  source: "wsol-tmp",
                  destination: "pool-quote",
                  mint: WSOL,
                  tokenAmount: { amount: "23292534", decimals: 9 },
                },
              },
            },
            {
              programId: SPL,
              stackHeight: 3,
              parsed: {
                type: "transferChecked",
                info: {
                  source: "wsol-tmp",
                  destination: "fee-quote",
                  mint: WSOL,
                  tokenAmount: { amount: "107467", decimals: 9 },
                },
              },
            },
            {
              programId: SPL,
              stackHeight: 2,
              parsed: {
                type: "closeAccount",
                info: { account: "wsol-tmp", owner: OWNER, destination: OWNER },
              },
            },
          ],
        },
      ],
      logMessages: [
        `Program ${PADRE} invoke [1]`,
        `Program ${SYS} invoke [2]`,
        `Program ${SYS} success`,
        `Program ${SPL} invoke [2]`,
        `Program ${SPL} success`,
        `Program ${SYS} invoke [2]`,
        `Program ${SYS} success`,
        `Program ${PUMP_AMM} invoke [2]`,
        `Program ${T22} invoke [3]`,
        `Program ${T22} success`,
        `Program ${SPL} invoke [3]`,
        `Program ${SPL} success`,
        `Program ${SPL} invoke [3]`,
        `Program ${SPL} success`,
        `Program ${PUMP_AMM} success`,
        `Program ${SPL} invoke [2]`,
        `Program ${SPL} success`,
        `Program ${PADRE} success`,
      ],
    },
    transaction: {
      message: {
        accountKeys: [
          { pubkey: OWNER, signer: true },
          { pubkey: "wsol-tmp", signer: false },
          { pubkey: "user-base", signer: false },
          { pubkey: "pool-base", signer: false },
        ],
        instructions: [{ programId: PADRE, accounts: [OWNER] }],
      },
    },
  };
}

function dexSwapFixture(
  programId: string,
  opts?: { dataHex?: string; tempWsolSell?: boolean; directNativeBuy?: boolean },
): SolanaTransaction {
  const quoteMint = opts?.directNativeBuy ? "native" : opts?.tempWsolSell ? WSOL : USDC;
  const isNative = Boolean(opts?.directNativeBuy);
  const isTempWsolSell = Boolean(opts?.tempWsolSell);
  const tx: SolanaTransaction = {
    blockTime: 1764220000,
    meta: {
      err: null,
      preBalances: [5_000_000_000, 0, 1_500_000, 1_500_000],
      postBalances: [4_000_000_000, 0, 1_500_000, 1_500_000],
      preTokenBalances: [
        {
          accountIndex: 2,
          mint: TOKEN_A,
          owner: OWNER,
          uiTokenAmount: { amount: isTempWsolSell ? "1000000000" : "0", decimals: 6 },
        },
        ...(isNative || isTempWsolSell
          ? []
          : [
              {
                accountIndex: 3,
                mint: USDC,
                owner: OWNER,
                uiTokenAmount: { amount: "500000000", decimals: 6 },
              },
            ]),
      ],
      postTokenBalances: [
        {
          accountIndex: 2,
          mint: TOKEN_A,
          owner: OWNER,
          uiTokenAmount: { amount: isTempWsolSell ? "0" : "1000000000", decimals: 6 },
        },
        ...(isNative || isTempWsolSell
          ? []
          : [
              {
                accountIndex: 3,
                mint: USDC,
                owner: OWNER,
                uiTokenAmount: { amount: "400000000", decimals: 6 },
              },
            ]),
      ],
      innerInstructions: [
        {
          index: isTempWsolSell ? 1 : 0,
          instructions: isNative
            ? [
                {
                  programId: SYS,
                  stackHeight: 2,
                  parsed: {
                    type: "transfer",
                    info: { source: OWNER, destination: "pool-sol", lamports: 1_000_000_000 },
                  },
                },
                {
                  programId: SPL,
                  stackHeight: 2,
                  parsed: {
                    type: "transferChecked",
                    info: {
                      source: "pool-tok",
                      destination: "user-tok",
                      mint: TOKEN_A,
                      tokenAmount: { amount: "1000000000", decimals: 6 },
                    },
                  },
                },
              ]
            : isTempWsolSell
              ? [
                  {
                    programId: SPL,
                    stackHeight: 2,
                    parsed: {
                      type: "transfer",
                      info: { source: "user-tok", destination: "pool-tok", amount: "1000000000" },
                    },
                  },
                  {
                    programId: SPL,
                    stackHeight: 2,
                    parsed: {
                      type: "transfer",
                      info: { source: "pool-wsol", destination: "wsol-tmp", amount: "2000000000" },
                    },
                  },
                ]
              : [
                  {
                    programId: SPL,
                    stackHeight: 2,
                    parsed: {
                      type: "transfer",
                      info: { source: "user-usdc", destination: "pool-usdc", amount: "100000000" },
                    },
                  },
                  {
                    programId: SPL,
                    stackHeight: 2,
                    parsed: {
                      type: "transfer",
                      info: { source: "pool-tok", destination: "user-tok", amount: "1000000000" },
                    },
                  },
                ],
        },
      ],
      logMessages: isTempWsolSell
        ? [
            `Program ${SPL} invoke [1]`,
            `Program ${SPL} success`,
            `Program ${programId} invoke [1]`,
            `Program ${SPL} invoke [2]`,
            `Program ${SPL} success`,
            `Program ${SPL} invoke [2]`,
            `Program ${SPL} success`,
            `Program ${programId} success`,
            `Program ${SPL} invoke [1]`,
            `Program ${SPL} success`,
          ]
        : [
            `Program ${programId} invoke [1]`,
            `Program ${isNative ? SYS : SPL} invoke [2]`,
            `Program ${isNative ? SYS : SPL} success`,
            `Program ${SPL} invoke [2]`,
            `Program ${SPL} success`,
            `Program ${programId} success`,
          ],
    },
    transaction: {
      message: {
        accountKeys: [
          { pubkey: OWNER, signer: true },
          { pubkey: "wsol-tmp", signer: false },
          { pubkey: "user-tok", signer: false },
          { pubkey: "user-usdc", signer: false },
        ],
        instructions: isTempWsolSell
          ? [
              {
                programId: SPL,
                parsed: {
                  type: "initializeAccount3",
                  info: { account: "wsol-tmp", mint: WSOL, owner: OWNER },
                },
              },
              {
                programId,
                data: opts?.dataHex ? base58(Buffer.from(opts.dataHex, "hex")) : undefined,
                accounts: [OWNER],
              },
              {
                programId: SPL,
                parsed: {
                  type: "closeAccount",
                  info: { account: "wsol-tmp", owner: OWNER, destination: OWNER },
                },
              },
            ]
          : [
              {
                programId,
                data: opts?.dataHex ? base58(Buffer.from(opts.dataHex, "hex")) : undefined,
                accounts: [OWNER],
              },
            ],
      },
    },
  };
  void quoteMint;
  return tx;
}

describe("PumpSwap v2, Pump SellV3 holder_rewards, and Layer-2 Solana DEX swaps", () => {
  it("decodes nested PumpSwap v2 buy_exact_quote_in_v2 with quote fee and temp WSOL leg", () => {
    const events = parseSolana(pumpSwapV2Fixture(), OWNER, "sig-psv2");
    const trades = events.filter((e) => e.direction !== "TRANSFER");
    expect(trades).toHaveLength(2);
    expect(trades[0]).toMatchObject({
      direction: "BUY",
      source: "SOLANA_RPC_PUMPSWAP_SWAP",
      tokenAddress: TOKEN_A,
      tradeAmountUi: "56727.989149",
      quoteTokenAddress: "native",
      quoteTokenSymbol: "SOL",
      quoteAmountUi: "0.023400001",
    });
    expect(trades[1]).toMatchObject({
      direction: "SELL",
      source: "SOLANA_RPC_PUMPSWAP_SWAP",
      tokenAddress: "native",
      amountRaw: "-23400001",
      quoteTokenAddress: TOKEN_A,
      quoteAmountUi: "56727.989149",
      tradeId: trades[0].tradeId,
    });
  });

  it("accepts Pump.fun SellV3 when holder_rewards mirrors creator_fee and rejects arbitrary values", () => {
    const { tx } = todayFixture("sell");
    const ev = tx.meta!.innerInstructions![0].instructions[6];
    const bytes = decodeBase58(ev.data!);
    const creatorFee = bytes.readBigUInt64LE(225);
    bytes.writeBigUInt64LE(creatorFee, 375);
    ev.data = base58(bytes);
    const trades = parseSolana(tx, todayOwner, "sig-sell-hr").filter(
      (e) => e.direction !== "TRANSFER",
    );
    expect(trades).toHaveLength(2);
    expect(trades[0].direction).toBe("SELL");
    expect(trades[1].direction).toBe("BUY");

    // Arbitrary non-matching holder_rewards still fails closed.
    bytes.writeBigUInt64LE(creatorFee + 1n, 375);
    ev.data = base58(bytes);
    expect(
      parseSolana(tx, todayOwner, "sig-sell-bad").every(
        (e) => e.direction === "TRANSFER",
      ),
    ).toBe(true);
  });

  it("decodes Raydium CLMM SPL-to-SPL swaps with exact tradeDetails", () => {
    const events = parseSolana(dexSwapFixture(RAYDIUM_CLMM), OWNER, "sig-ray");
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      direction: "BUY",
      source: "SOLANA_RPC_DEX_SWAP",
      tokenAddress: TOKEN_A,
      tradeAmountUi: "1000.000000",
      quoteTokenAddress: USDC,
      quoteTokenSymbol: "USDC",
      quoteAmountUi: "100.000000",
    });
    expect(events[1]).toMatchObject({
      direction: "SELL",
      source: "SOLANA_RPC_DEX_SWAP",
      tokenAddress: USDC,
      quoteTokenAddress: TOKEN_A,
      tradeId: events[0].tradeId,
    });
  });

  it("decodes Meteora DLMM temp-WSOL sell (closeAccount) and direct native-SOL buy", () => {
    const sellEvents = parseSolana(
      dexSwapFixture(METEORA_DLMM, { tempWsolSell: true }),
      OWNER,
      "sig-met-sell",
    );
    const sellTrades = sellEvents.filter((e) => e.direction !== "TRANSFER");
    expect(sellTrades).toHaveLength(2);
    expect(sellTrades[0]).toMatchObject({
      direction: "SELL",
      source: "SOLANA_RPC_DEX_SWAP",
      tokenAddress: TOKEN_A,
      quoteTokenAddress: "native",
      quoteTokenSymbol: "SOL",
      quoteAmountUi: "2.000000000",
    });
    expect(sellTrades[1]).toMatchObject({
      direction: "BUY",
      source: "SOLANA_RPC_DEX_SWAP",
      logIndex: "native:close:2",
      amountRaw: "2000000000",
    });

    const buyEvents = parseSolana(
      dexSwapFixture(METEORA_DLMM, { directNativeBuy: true }),
      OWNER,
      "sig-met-buy",
    );
    expect(buyEvents.map((e) => [e.direction, e.source, e.tokenAddress])).toEqual([
      ["BUY", "SOLANA_RPC_DEX_SWAP", TOKEN_A],
      ["SELL", "SOLANA_RPC_DEX_SWAP", "native"],
    ]);
  });

  it("decodes Jupiter v6 shared_accounts_route while rejecting unknown programs, non-signer, and caught CPIs", async () => {
    const jup = dexSwapFixture(JUPITER, {
      dataHex: "c1209b3341d69c810000000000000000",
    });
    const jupEvents = parseSolana(jup, OWNER, "sig-jup-shared");
    expect(jupEvents.map((e) => e.direction)).toEqual(["BUY", "SELL"]);
    expect(jupEvents.every((e) => isVerifiedWatchSwap("solana", e))).toBe(true);
    expect(jupEvents.every((e) => isVerifiedWatchSwap("bsc", e))).toBe(false);

    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const prismaTx = {
      watchedWalletEvent: { updateMany },
    } as unknown as Prisma.TransactionClient;
    expect(await upgradeWatchSwaps(prismaTx, "w1", "solana", jupEvents)).toBe(2);

    // Unknown program -> stays TRANSFER
    expect(
      parseSolana(dexSwapFixture("UnknownProg11111111111111111111111111111111"), OWNER, "sig-unk").every(
        (e) => e.direction === "TRANSFER",
      ),
    ).toBe(true);

    // Non-signer -> stays TRANSFER
    const unsigned = dexSwapFixture(RAYDIUM_CLMM);
    unsigned.transaction.message.accountKeys![0].signer = false;
    expect(
      parseSolana(unsigned, OWNER, "sig-unsig").every(
        (e) => e.direction === "TRANSFER",
      ),
    ).toBe(true);

    // Caught failed CPI -> stays TRANSFER
    const caught = dexSwapFixture(RAYDIUM_CLMM);
    caught.meta!.logMessages![2] = `Program ${SPL} failed: caught`;
    expect(
      parseSolana(caught, OWNER, "sig-caught").every(
        (e) => e.direction === "TRANSFER",
      ),
    ).toBe(true);
  });

  it("supports 24-byte Pump.fun buy_v2 and multi-hop Router(Raydium CLMM + Pump) swaps", () => {
    const v2 = bondingFixture("buy_v2");
    const v2Bytes = pumpfunData(v2.transaction.message.instructions[0].data)!;
    v2.transaction.message.instructions[0].data = base58(v2Bytes.subarray(0, 24));
    expect(
      parseSolana(v2, fixtureOwner, "sig-v2-24").map((e) => e.direction),
    ).toEqual(["BUY", "SELL"]);

    const INTERMEDIATE = "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh";
    const multiHop: SolanaTransaction = {
      blockTime: 1764209219,
      meta: {
        err: null,
        preBalances: [5_000_000_000, 0, 0, 1_513_840],
        postBalances: [2_030_000_000, 0, 0, 1_513_840],
        preTokenBalances: [
          {
            accountIndex: 3,
            mint: TOKEN_A,
            owner: OWNER,
            uiTokenAmount: { amount: "0", decimals: 6 },
          },
        ],
        postTokenBalances: [
          {
            accountIndex: 3,
            mint: TOKEN_A,
            owner: OWNER,
            uiTokenAmount: { amount: "21400037402396", decimals: 6 },
          },
        ],
        innerInstructions: [
          {
            index: 0,
            instructions: [
              {
                programId: SPL,
                stackHeight: 2,
                parsed: {
                  type: "initializeAccount3",
                  info: { account: "wsol-tmp", mint: WSOL, owner: OWNER },
                },
              },
              {
                programId: SYS,
                stackHeight: 2,
                parsed: {
                  type: "transfer",
                  info: { source: OWNER, destination: "wsol-tmp", lamports: 2970000000 },
                },
              },
              {
                programId: T22,
                stackHeight: 2,
                parsed: {
                  type: "initializeAccount3",
                  info: { account: "mid-tmp", mint: INTERMEDIATE, owner: OWNER },
                },
              },
              { programId: RAYDIUM_CLMM, stackHeight: 2, accounts: [OWNER] },
              {
                programId: SPL,
                stackHeight: 3,
                parsed: {
                  type: "transferChecked",
                  info: {
                    source: "wsol-tmp",
                    destination: "ray-wsol",
                    mint: WSOL,
                    tokenAmount: { amount: "2970000000", decimals: 9 },
                  },
                },
              },
              {
                programId: T22,
                stackHeight: 3,
                parsed: {
                  type: "transferChecked",
                  info: {
                    source: "ray-mid",
                    destination: "mid-tmp",
                    mint: INTERMEDIATE,
                    tokenAmount: { amount: "138418213", decimals: 8 },
                  },
                },
              },
              { programId: PUMP_BONDING, stackHeight: 2, accounts: [OWNER] },
              {
                programId: T22,
                stackHeight: 3,
                parsed: {
                  type: "transferChecked",
                  info: {
                    source: "pump-tok",
                    destination: "user-tok",
                    mint: TOKEN_A,
                    tokenAmount: { amount: "21400037402396", decimals: 6 },
                  },
                },
              },
              {
                programId: T22,
                stackHeight: 3,
                parsed: {
                  type: "transferChecked",
                  info: {
                    source: "mid-tmp",
                    destination: "pump-mid",
                    mint: INTERMEDIATE,
                    tokenAmount: { amount: "138418213", decimals: 8 },
                  },
                },
              },
              {
                programId: SPL,
                stackHeight: 2,
                parsed: {
                  type: "closeAccount",
                  info: { account: "wsol-tmp", owner: OWNER, destination: OWNER },
                },
              },
            ],
          },
        ],
        logMessages: [
          `Program ${PADRE} invoke [1]`,
          `Program ${SPL} invoke [2]`,
          `Program ${SPL} success`,
          `Program ${SYS} invoke [2]`,
          `Program ${SYS} success`,
          `Program ${T22} invoke [2]`,
          `Program ${T22} success`,
          `Program ${RAYDIUM_CLMM} invoke [2]`,
          `Program ${SPL} invoke [3]`,
          `Program ${SPL} success`,
          `Program ${T22} invoke [3]`,
          `Program ${T22} success`,
          `Program ${RAYDIUM_CLMM} success`,
          `Program ${PUMP_BONDING} invoke [2]`,
          `Program ${T22} invoke [3]`,
          `Program ${T22} success`,
          `Program ${T22} invoke [3]`,
          `Program ${T22} success`,
          `Program ${PUMP_BONDING} success`,
          `Program ${SPL} invoke [2]`,
          `Program ${SPL} success`,
          `Program ${PADRE} success`,
        ],
      },
      transaction: {
        message: {
          accountKeys: [
            { pubkey: OWNER, signer: true },
            { pubkey: "wsol-tmp", signer: false },
            { pubkey: "mid-tmp", signer: false },
            { pubkey: "user-tok", signer: false },
          ],
          instructions: [{ programId: PADRE, accounts: [OWNER] }],
        },
      },
    };
    const multiTrades = parseSolana(multiHop, OWNER, "sig-multi").filter(
      (e) => e.direction !== "TRANSFER",
    );
    expect(multiTrades).toHaveLength(2);
    expect(multiTrades[0]).toMatchObject({
      direction: "BUY",
      source: "SOLANA_RPC_DEX_SWAP",
      tokenAddress: TOKEN_A,
      quoteTokenAddress: "native",
      quoteTokenSymbol: "SOL",
      quoteAmountUi: "2.970000000",
    });
    expect(multiTrades[1]).toMatchObject({
      direction: "SELL",
      source: "SOLANA_RPC_DEX_SWAP",
      tokenAddress: "native",
      amountRaw: "-2970000000",
    });
  });
});
