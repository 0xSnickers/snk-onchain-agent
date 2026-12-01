import { buildTrackedPositions } from "./market-token-positions.calc";

describe("buildTrackedPositions", () => {
  const wallets = [
    {
      id: "w1",
      address: "0x1111111111111111111111111111111111111111",
      label: "Alpha KOL",
      avatarUrl: "https://unavatar.io/x/alpha",
      twitterUsername: "alpha",
    },
    {
      id: "w2",
      address: "0x2222222222222222222222222222222222222222",
      label: "Closed KOL",
      avatarUrl: "https://gmgn.ai/blocked.png",
      twitterUsername: "closed",
    },
    {
      id: "w3",
      address: "0x3333333333333333333333333333333333333333",
      label: "Idle Wallet",
      avatarUrl: null,
      twitterUsername: null,
    },
  ];

  it("computes live on-chain holdings, realized+unrealized PnL, and sorts HOLDING before CLOSED", () => {
    const trades = [
      {
        walletId: "w1",
        direction: "BUY",
        amountUi: "1000",
        tradeAmountUi: "1000",
        valueUsd: "100",
        blockTime: new Date("2026-11-28T06:00:00Z"),
      },
      {
        walletId: "w1",
        direction: "SELL",
        amountUi: "400",
        tradeAmountUi: "400",
        valueUsd: "80",
        blockTime: new Date("2026-11-28T07:00:00Z"),
      },
      {
        walletId: "w2",
        direction: "BUY",
        amountUi: "500",
        tradeAmountUi: "500",
        valueUsd: "50",
        blockTime: new Date("2026-11-28T05:00:00Z"),
      },
      {
        walletId: "w2",
        direction: "SELL",
        amountUi: "500",
        tradeAmountUi: "500",
        valueUsd: "35",
        blockTime: new Date("2026-11-28T08:00:00Z"),
      },
    ];

    const onchain = new Map<string, number>([
      ["w1", 600],
      ["w2", 0],
      ["w3", 0],
    ]);

    const res = buildTrackedPositions(wallets, trades, onchain, 0.2);

    expect(res.trackedWalletCount).toBe(3);
    expect(res.holdingWalletCount).toBe(1);
    expect(res.tradedWalletCount).toBe(2);
    expect(res.items).toHaveLength(2);

    const [holding, closed] = res.items;
    expect(holding.walletId).toBe("w1");
    expect(holding.status).toBe("HOLDING");
    expect(holding.balanceSource).toBe("ONCHAIN_RPC");
    expect(holding.holdingTokens).toBe("600");
    expect(holding.holdingUsd).toBeCloseTo(120, 6);
    expect(holding.avgBuyPriceUsd).toBeCloseTo(0.1, 6);
    expect(holding.pnlUsd).toBeCloseTo(100, 6); // 80 sold + 120 holding - 100 bought
    expect(holding.pnlPercent).toBeCloseTo(100, 6);

    expect(closed.walletId).toBe("w2");
    expect(closed.status).toBe("CLOSED");
    expect(closed.avatarUrl).toBeNull(); // gmgn.ai blocked
    expect(closed.holdingTokens).toBe("0");
    expect(closed.pnlUsd).toBeCloseTo(-15, 6);
    expect(closed.pnlPercent).toBeCloseTo(-30, 6);

    expect(res.totalHoldingUsd).toBeCloseTo(120, 6);
    expect(res.totalBuyUsd).toBeCloseTo(150, 6);
    expect(res.totalSellUsd).toBeCloseTo(115, 6);
    expect(res.totalPnlUsd).toBeCloseTo(85, 6);
  });

  it("falls back to LEDGER_ESTIMATE when RPC balance is missing and leaves PnL null if cost basis unknown", () => {
    const trades = [
      {
        walletId: "w1",
        direction: "BUY",
        amountUi: "200",
        tradeAmountUi: "200",
        valueUsd: "40",
        blockTime: new Date("2026-11-28T06:00:00Z"),
      },
    ];
    // w1 missing from RPC map; w3 holds tokens on-chain without any recorded BUY in ledger
    const onchain = new Map<string, number>([["w3", 100]]);
    const res = buildTrackedPositions(wallets, trades, onchain, 0.5);

    const w1 = res.items.find((i) => i.walletId === "w1")!;
    const w3 = res.items.find((i) => i.walletId === "w3")!;

    expect(w1.balanceSource).toBe("LEDGER_ESTIMATE");
    expect(w1.holdingTokens).toBe("200");
    expect(w1.holdingUsd).toBeCloseTo(100, 6);
    expect(w1.pnlUsd).toBeCloseTo(60, 6);

    expect(w3.balanceSource).toBe("ONCHAIN_RPC");
    expect(w3.holdingUsd).toBeCloseTo(50, 6);
    expect(w3.pnlUsd).toBeNull();
    expect(w3.pnlPercent).toBeNull();
  });

  it("treats dust holdings under $0.01 as CLOSED", () => {
    const trades = [
      {
        walletId: "w1",
        direction: "BUY",
        amountUi: "100",
        tradeAmountUi: "100",
        valueUsd: "10",
        blockTime: new Date("2026-11-28T06:00:00Z"),
      },
      {
        walletId: "w1",
        direction: "SELL",
        amountUi: "99.99",
        tradeAmountUi: "99.99",
        valueUsd: "12",
        blockTime: new Date("2026-11-28T07:00:00Z"),
      },
    ];
    const onchain = new Map<string, number>([["w1", 0.01]]);
    const res = buildTrackedPositions([wallets[0]], trades, onchain, 0.1);
    expect(res.items[0].status).toBe("CLOSED");
    expect(res.items[0].holdingTokens).toBe("0");
    expect(res.items[0].pnlUsd).toBeCloseTo(2, 6);
  });
});
