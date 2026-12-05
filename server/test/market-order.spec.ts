import { MarketOrderService } from "../src/modules/market/market-order.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { BawService } from "../src/modules/wallet/baw.service";
import { WalletService } from "../src/modules/wallet/wallet.service";
const ADDRESS = "0x" + "12".repeat(20),
  TOKEN = "0x" + "ab".repeat(20);
describe("read-only baw order reconciliation", () => {
  function fixture(status = "PENDING") {
    const record = {
      kind: "MARKET_SWAP",
      walletScope: `EVM:${ADDRESS}`,
      contextJson: { chain: "bsc", tokenAddress: TOKEN, payAsset: "BNB" },
      actions: [
        { name: "market.swap", detailJson: { orderId: "fixture-order" } },
      ],
    };
    const order = {
      orderId: "fixture-order",
      chain: "56",
      fromToken: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
      toToken: TOKEN,
      status,
      txHash: status === "FINISHED" ? "0x" + "ef".repeat(32) : null,
      toTokenActualQty: "1.2",
      refund: [{ tokenAddress: TOKEN, symbol: "FIX", amount: "0.1" }],
    };
    const update = jest.fn().mockResolvedValue({});
    const run = jest
      .fn()
      .mockResolvedValue({ list: [order], sessionToken: "secret" });
    const db = {
      agentRun: { findUnique: jest.fn().mockResolvedValue(record), update },
    } as unknown as PrismaService;
    const connected = jest.fn().mockResolvedValue(ADDRESS);
    const service = new MarketOrderService(
      db,
      { run } as unknown as BawService,
      { connected } as unknown as WalletService,
    );
    return { service, order, record, run, update, connected };
  }
  it.each([
    ["PENDING", "SUBMITTED"],
    ["FAILED", "FAILED"],
    ["FINISHED", "SUCCEEDED"],
  ])(
    "maps %s to %s only from the real order shape",
    async (input, expected) => {
      const f = fixture(input);
      const result = await f.service.status("fixture-id");
      expect(result.status).toBe(expected);
      expect(f.run).toHaveBeenCalledWith("orders", {
        orderId: "fixture-order",
      });
      expect(result.actualOutAmount).toBe("1.2");
      expect(result.refunds).toHaveLength(1);
      expect(JSON.stringify(result)).not.toContain("secret");
    },
  );
  it("never calls a completed order successful without a valid transaction hash", async () => {
    const f = fixture("FINISHED");
    f.order.txHash = null;
    expect((await f.service.status("id")).status).toBe("UNKNOWN");
  });
  it("denies another wallet's order before querying CLI orders", async () => {
    const f = fixture();
    f.connected.mockResolvedValue(TOKEN);
    await expect(f.service.status("id")).rejects.toMatchObject({
      code: "RUN_NOT_FOUND",
    });
    expect(f.run).not.toHaveBeenCalled();
  });
  it("keeps an interrupted execution unknown without submitting anything", async () => {
    const f = fixture();
    f.record.actions = [];
    expect((await f.service.status("id")).status).toBe("UNKNOWN");
    expect(f.run).not.toHaveBeenCalled();
  });
  it("rejects mismatched upstream receipt rather than claiming success", async () => {
    const f = fixture("FINISHED");
    f.order.chain = "1";
    await expect(f.service.status("id")).rejects.toMatchObject({
      code: "ORDER_UNVERIFIED",
    });
    expect(f.update).not.toHaveBeenCalled();
  });
});
