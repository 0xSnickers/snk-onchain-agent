import { MarketSwapService } from "../src/modules/market/market-swap.service";
import { agentEnv } from "../src/config/agent-env";
import { fixture, TOKEN, MINT } from "./market-token-quote.fixture";

const base = {
  chain: "bsc",
  tokenAddress: TOKEN,
  payAsset: "BNB",
  amount: "0.001",
  slippage: "0.5",
  confirmationText: "确认兑换 0.001 BNB",
} as const;

describe("read-only release market swap policy", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    "",
    "确认买入 0.001 BNB",
    "确认兑换 0.001 BNB ",
    " 确认兑换 0.001 BNB",
    undefined,
  ])(
    "requires exact confirmation without trimming (%s)",
    async (confirmationText) => {
      const f = fixture();
      const validate = jest.spyOn(f.quote, "validate");
      await expect(
        new MarketSwapService(f.quote).swap({
          ...base,
          confirmationText: confirmationText!,
        }),
      ).rejects.toMatchObject({ code: "CONFIRM_REQUIRED" });
      expect(validate).not.toHaveBeenCalled();
      expect(f.status).not.toHaveBeenCalled();
      expect(f.json).not.toHaveBeenCalled();
    },
  );

  it.each([false, true])(
    "always rejects valid confirmations with executionEnabled=%s",
    async (enabled) => {
      const saved = agentEnv.executionEnabled;
      agentEnv.executionEnabled = enabled; // In-memory policy test; never modifies process.env.
      const f = fixture();
      const quote = jest.spyOn(f.quote, "quote");
      try {
        for (const input of [
          base,
          {
            ...base,
            chain: "solana" as const,
            payAsset: "SOL" as const,
            tokenAddress: MINT,
            confirmationText: "确认兑换 0.001 SOL",
          },
        ]) {
          await expect(
            new MarketSwapService(f.quote).swap(input),
          ).rejects.toMatchObject({
            code: "EXECUTION_DISABLED",
            status: 409,
          });
        }
        expect(quote).not.toHaveBeenCalled();
        expect(f.status).not.toHaveBeenCalled();
        expect(f.json).not.toHaveBeenCalled();
      } finally {
        agentEnv.executionEnabled = saved;
      }
    },
  );

  it("preserves the literal amount in confirmation", async () => {
    const f = fixture();
    const service = new MarketSwapService(f.quote);
    await expect(
      service.swap({ ...base, amount: "0.0010" }),
    ).rejects.toMatchObject({ code: "CONFIRM_REQUIRED" });
    await expect(
      service.swap({
        ...base,
        amount: "0.0010",
        confirmationText: "确认兑换 0.0010 BNB",
      }),
    ).rejects.toMatchObject({ code: "EXECUTION_DISABLED" });
  });

  it("retains validation and displayed quote expiry checks before the release rejection", async () => {
    const service = new MarketSwapService(fixture().quote);
    await expect(
      service.swap({ ...base, tokenAddress: "invalid" }),
    ).rejects.toMatchObject({ code: "TOKEN_ADDRESS_INVALID" });
    for (const quoteFetchedAt of [
      "invalid",
      new Date(Date.now() - 16000).toISOString(),
      new Date(Date.now() + 60000).toISOString(),
    ]) {
      await expect(
        service.swap({ ...base, quoteFetchedAt }),
      ).rejects.toMatchObject({ code: "QUOTE_EXPIRED" });
    }
  });
});
