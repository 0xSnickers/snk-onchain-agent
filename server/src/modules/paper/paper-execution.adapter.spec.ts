import { PaperExecutionAdapter } from "./paper-execution.adapter";

describe("PaperExecutionAdapter", () => {
  const adapter = new PaperExecutionAdapter();

  it("simulates BUY with dynamic liquidity slippage, 0.25% DEX fee, and per-chain gas", async () => {
    const fill = await adapter.execute({
      chain: "bsc",
      tokenAddress: "0x1111111111111111111111111111111111111111",
      symbol: "ALPHA",
      side: "BUY",
      midPriceUsd: 0.02,
      liquidityUsd: 100_000,
      amountUsd: 100,
      entrySource: "FUSION",
      reason: "test",
      signalId: "sig-1",
    });

    expect(fill.mode).toBe("PAPER");
    expect(fill.executedPriceUsd).toBeGreaterThan(0.02);
    expect(fill.feeUsd).toBeCloseTo(0.25, 4);
    expect(fill.gasUsd).toBe(0.15);
    expect(fill.netCashDeltaUsd).toBeCloseTo(-100.15, 4);
    expect(fill.quantity).toBeGreaterThan(0);
    expect(fill.quantity).toBeLessThan(100 / 0.02);
  });

  it("simulates SELL on Solana with negative slippage, fee, and $0.05 gas", async () => {
    const fill = await adapter.execute({
      chain: "solana",
      tokenAddress: "So11111111111111111111111111111111111111112",
      symbol: "SOLMEME",
      side: "SELL",
      midPriceUsd: 0.04,
      liquidityUsd: 50_000,
      quantity: 2500,
      entrySource: "SCANNER",
      reason: "TRAILING_STOP",
      signalId: null,
    });

    expect(fill.executedPriceUsd).toBeLessThan(0.04);
    expect(fill.gasUsd).toBe(0.05);
    expect(fill.netCashDeltaUsd).toBeGreaterThan(90);
    expect(fill.netCashDeltaUsd).toBeLessThan(100);
  });
});
