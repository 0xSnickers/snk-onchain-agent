import { AppError } from "../src/common/http";
import { SWAP_ABI } from "../src/modules/market/market-unsigned-route.provider";
import * as ledger from "../src/modules/wallet/wallet-delegation";
import { base, lifiQuote, lifiCalls } from "./market-lifi.fixture";
import {
  fixture,
  RECIPIENT,
  MINT,
  SOL_RECIPIENT,
} from "./market-token-quote.fixture";

const legacy = "0x" + "56".repeat(20);

describe("quote recipient uses one connected wallet snapshot, never the historical ledger", () => {
  const savedBsc = process.env.BSC_RPC_URL;
  const savedSolana = process.env.SOLANA_RPC_URL;
  beforeEach(() => {
    process.env.BSC_RPC_URL = "http://localhost:1234";
    process.env.SOLANA_RPC_URL = "http://localhost:1234";
  });
  afterEach(() => {
    jest.restoreAllMocks();
    if (savedBsc === undefined) delete process.env.BSC_RPC_URL;
    else process.env.BSC_RPC_URL = savedBsc;
    if (savedSolana === undefined) delete process.env.SOLANA_RPC_URL;
    else process.env.SOLANA_RPC_URL = savedSolana;
  });
  function oldLedger() {
    return jest.spyOn(ledger, "readLedger").mockReturnValue({
      address: legacy,
      scope: "EVM:" + legacy,
      contracts: [],
    });
  }
  it.each(["BNB", "USDT"] as const)(
    "encodes connected A in the %s Pancake draft despite ledger B",
    async (payAsset) => {
      const f = fixture();
      const readLedger = oldLedger();
      const quote = await f.quote.quote({ ...base, payAsset });
      expect(quote.unsignedRoute?.recipient).toBe(RECIPIENT);
      const native = payAsset === "BNB";
      const decoded = SWAP_ABI.decodeFunctionData(
        native ? "swapExactETHForTokens" : "swapExactTokensForTokens",
        quote.unsignedRoute!.data!,
      );
      expect(String(decoded[native ? 2 : 3]).toLowerCase()).toBe(RECIPIENT);
      for (const [url] of lifiCalls(f)) {
        const params = new URL(url).searchParams;
        expect(params.get("fromAddress")).toBe(RECIPIENT);
        expect(params.get("toAddress")).toBe(RECIPIENT);
      }
      expect(f.status).toHaveBeenCalledTimes(1);
      expect(readLedger).not.toHaveBeenCalled();
    },
  );
  it("uses the same connected A for Li.Fi's request and winning route despite ledger B", async () => {
    const f = fixture();
    const readLedger = oldLedger();
    f.setLifi(lifiQuote());
    const quote = await f.quote.quote(base);
    expect(quote.dex).toBe("LIFI");
    expect(quote.unsignedRoute?.recipient).toBe(RECIPIENT);
    expect(lifiCalls(f)).toHaveLength(1);
    const params = new URL(lifiCalls(f)[0][0]).searchParams;
    expect(params.get("fromAddress")).toBe(RECIPIENT);
    expect(params.get("toAddress")).toBe(RECIPIENT);
    expect(f.status).toHaveBeenCalledTimes(1);
    expect(readLedger).not.toHaveBeenCalled();
  });
  it.each(["UNCONNECTED", "AUTHORIZING", "CREATING"])(
    "rejects %s on either chain even with ledger B",
    async (status) => {
      const f = fixture();
      const readLedger = oldLedger();
      f.status.mockResolvedValue({ status, login: null });
      for (const input of [
        base,
        {
          ...base,
          chain: "solana" as const,
          tokenAddress: MINT,
          payAsset: "SOL" as const,
        },
      ]) {
        await expect(f.quote.quote(input)).rejects.toMatchObject({
          code: "WALLET_NOT_CONNECTED",
          status: 409,
        });
      }
      expect(readLedger).not.toHaveBeenCalled();
      expect(f.json).not.toHaveBeenCalled();
    },
  );
  it("requires the connected chain address rather than borrowing ledger B", async () => {
    const f = fixture();
    const readLedger = oldLedger();
    f.status.mockResolvedValue({
      status: "CONNECTED",
      login: null,
      addresses: [],
    });
    await expect(f.quote.quote(base)).rejects.toMatchObject({
      code: "WALLET_ADDRESS_MISSING",
    });
    expect(readLedger).not.toHaveBeenCalled();
    expect(f.json).not.toHaveBeenCalled();
  });
  it("keeps status failures explicit without consulting the ledger", async () => {
    const f = fixture();
    const readLedger = oldLedger();
    f.status.mockRejectedValue(
      new AppError("NETWORK_ERROR", "Status unavailable", 502),
    );
    await expect(f.quote.quote(base)).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      status: 502,
    });
    expect(readLedger).not.toHaveBeenCalled();
    expect(f.json).not.toHaveBeenCalled();
  });
  it("uses the actual connected Solana recipient while leaving transaction construction unavailable", async () => {
    const f = fixture();
    const readLedger = oldLedger();
    const quote = await f.quote.quote({
      ...base,
      chain: "solana",
      tokenAddress: MINT,
      payAsset: "SOL",
    });
    expect(quote.unsignedRoute).toMatchObject({
      available: false,
      recipient: SOL_RECIPIENT,
      transactionBase64: null,
      reason: "SOLANA_UNSIGNED_ROUTE_UNAVAILABLE",
    });
    expect(f.status).toHaveBeenCalledTimes(1);
    expect(readLedger).not.toHaveBeenCalled();
  });
});
