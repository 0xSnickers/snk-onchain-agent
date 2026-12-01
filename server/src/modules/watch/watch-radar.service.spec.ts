import { aggregateConvergenceBuys } from "./watch-radar.service";

const mkBuy = (overrides: {
  id: string;
  walletId: string;
  tokenAddress: string;
  tokenSymbol: string;
  blockTime: string;
  valueUsd?: string | null;
  quoteAmountUi?: string | null;
}) => ({
  id: overrides.id,
  walletId: overrides.walletId,
  chain: "bsc",
  txHash: `0xtx-${overrides.id}`,
  blockTime: new Date(overrides.blockTime),
  fetchedAt: new Date(overrides.blockTime),
  tokenAddress: overrides.tokenAddress,
  tokenSymbol: overrides.tokenSymbol,
  tokenName: overrides.tokenSymbol,
  imageUrl: null,
  amountUi: "1000",
  valueUsd: overrides.valueUsd ?? "50",
  quoteTokenSymbol: "BNB",
  quoteAmountUi: overrides.quoteAmountUi ?? "0.1",
  wallet: {
    id: overrides.walletId,
    address: `0x${overrides.walletId.padEnd(40, "1")}`,
    label: `KOL-${overrides.walletId}`,
    avatarUrl: null,
    twitterUsername: null,
    twitterName: null,
  },
});

describe("aggregateConvergenceBuys", () => {
  it("keeps only tokens bought by >= 2 distinct tracked wallets and ignores single-wallet repeat buys", () => {
    const events = [
      mkBuy({
        id: "e1",
        walletId: "w1",
        tokenAddress: "0xAAA",
        tokenSymbol: "CONVERGE",
        blockTime: "2026-11-28T07:05:00.000Z",
        valueUsd: "120",
        quoteAmountUi: "0.2",
      }),
      mkBuy({
        id: "e2",
        walletId: "w2",
        tokenAddress: "0xaaa",
        tokenSymbol: "CONVERGE",
        blockTime: "2026-11-28T07:01:00.000Z",
        valueUsd: "80",
        quoteAmountUi: "0.15",
      }),
      // Same single wallet buying twice should NOT trigger >= 2 wallet convergence
      mkBuy({
        id: "e3",
        walletId: "w1",
        tokenAddress: "0xBBB",
        tokenSymbol: "SOLO",
        blockTime: "2026-11-28T07:06:00.000Z",
      }),
      mkBuy({
        id: "e4",
        walletId: "w1",
        tokenAddress: "0xbbb",
        tokenSymbol: "SOLO",
        blockTime: "2026-11-28T07:04:00.000Z",
      }),
    ];

    const result = aggregateConvergenceBuys("bsc", events, 2);
    expect(result).toHaveLength(1);
    expect(result[0]!.tokenSymbol).toBe("CONVERGE");
    expect(result[0]!.buyerCount).toBe(2);
    expect(result[0]!.buyTxCount).toBe(2);
    expect(result[0]!.totalBuyUsd).toBe("200");
    expect(result[0]!.totalQuoteAmountUi).toBe("0.35");
    expect(result[0]!.spanSeconds).toBe(240);
    expect(result[0]!.buyers.map((b) => b.walletId)).toEqual(["w1", "w2"]);

    // Raising threshold to 3 excludes 2-wallet tokens
    expect(aggregateConvergenceBuys("bsc", events, 3)).toHaveLength(0);
  });
});
