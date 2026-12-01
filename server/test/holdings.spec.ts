import { ChainlinkPriceProvider } from "../src/modules/wallet/chainlink-price.provider";
import { HoldingsService } from "../src/modules/wallet/holdings.service";
import { ConnectedWalletService } from "../src/modules/wallet/connected-wallet.service";
import { ConnectedHoldingsProvider } from "../src/modules/wallet/connected-holdings.provider";
import { WalletService } from "../src/modules/wallet/wallet.service";
import { AppError } from "../src/common/http";
import * as ledger from "../src/modules/wallet/wallet-delegation";

const address = "0x" + "ab".repeat(20);
const other = "0x" + "cd".repeat(20);
const solana = "So11111111111111111111111111111111111111112";
function fixture() {
  const status = jest.fn().mockResolvedValue({
    status: "CONNECTED",
    login: null,
    addresses: [{ binanceChainId: "56", chainName: "BSC", address }],
  });
  const wallet = new ConnectedWalletService({
    status,
  } as unknown as WalletService);
  const native = jest.fn().mockResolvedValue({
    kind: "NATIVE",
    symbol: "BNB",
    name: "BNB",
    balance: "1.0",
    contractAddress: null,
    decimals: 18,
    valueUsd: null,
    holders: null,
    holdersConfidence: null,
    imageUrl: null,
  });
  const price = jest.fn().mockResolvedValue(null);
  const service = new HoldingsService(
    wallet,
    {
      native,
      bscBlock: jest.fn().mockResolvedValue("0x123"),
    } as unknown as ConnectedHoldingsProvider,
    { quote: price } as unknown as ChainlinkPriceProvider,
  );
  return { service, status, native, wallet, price };
}

describe("connected wallet holdings source and cache", () => {
  afterEach(() => jest.restoreAllMocks());
  it.each(["UNCONNECTED", "AUTHORIZING", "CREATING", "DELEGATED"])(
    "fails closed for %s without reading ledger or RPC",
    async (state) => {
      const f = fixture();
      const readLedger = jest
        .spyOn(ledger, "readLedger")
        .mockImplementation(() => {
          throw new Error("ledger forbidden");
        });
      f.status.mockResolvedValue({ status: state, login: null });
      await expect(f.service.current()).rejects.toMatchObject({
        code: "WALLET_NOT_CONNECTED",
      });
      expect(readLedger).not.toHaveBeenCalled();
      expect(f.native).not.toHaveBeenCalled();
    },
  );
  it("uses only status addresses, declares native-only coverage and never reads contracts", async () => {
    const f = fixture();
    const readLedger = jest
      .spyOn(ledger, "readLedger")
      .mockImplementation(() => {
        throw new Error("ledger forbidden");
      });
    const result = await f.service.current();
    expect(result).toMatchObject({
      address,
      scope: "EVM:" + address,
      addressSource: "WALLET_STATUS_ADDRESSES",
      coverage: "NATIVE_ONLY",
      stale: false,
      refreshError: null,
      maxAgeMs: 180_000,
    });
    expect(result.assets).toHaveLength(1);
    expect(result.assets[0]).toMatchObject({ kind: "NATIVE", valueUsd: null });
    expect(readLedger).not.toHaveBeenCalled();
    expect(f.native).toHaveBeenCalledWith("bsc", address, "0x123");
  });
  it("checks status on cache hits, bypasses on fresh and expires at 3 minutes", async () => {
    const f = fixture();
    const now = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(now);
    const first = await f.service.current();
    expect(await f.service.current()).toEqual(first);
    expect(f.status).toHaveBeenCalledTimes(4);
    expect(f.native).toHaveBeenCalledTimes(1);
    expect(f.price).toHaveBeenCalledTimes(4);
    await f.service.current(true);
    expect(f.native).toHaveBeenCalledTimes(2);
    expect(f.price).toHaveBeenCalledTimes(6);
    jest.spyOn(Date, "now").mockReturnValue(now + 179999);
    await f.service.current();
    expect(f.native).toHaveBeenCalledTimes(2);
    jest.spyOn(Date, "now").mockReturnValue(now + 180000);
    await f.service.current();
    expect(f.native).toHaveBeenCalledTimes(3);
  });
  it("invalidates cached holdings on disconnect and refuses cached data on status failure", async () => {
    const f = fixture();
    await f.service.current();
    const connected = await f.status();
    f.status.mockResolvedValue({ status: "UNCONNECTED", login: null });
    await expect(f.service.current()).rejects.toMatchObject({
      code: "WALLET_NOT_CONNECTED",
    });
    f.status.mockResolvedValue(connected);
    await f.service.current();
    expect(f.native).toHaveBeenCalledTimes(2);
    f.status.mockRejectedValue(new AppError("NETWORK_ERROR", "unavailable"));
    await expect(f.service.current()).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
  });
  it("partitions wallet switches and rejects a switch/disconnect during RPC", async () => {
    const f = fixture();
    const connected = await f.status();
    await f.service.current();
    f.status.mockResolvedValue({
      ...connected,
      addresses: [{ ...connected.addresses[0], address: other }],
    });
    expect((await f.service.current()).address).toBe(other);
    expect(f.native).toHaveBeenLastCalledWith("bsc", other, "0x123");
    f.status.mockResolvedValueOnce(connected);
    await expect(f.service.current(true)).rejects.toMatchObject({
      code: "WALLET_CHANGED",
    });
    f.status
      .mockResolvedValueOnce(connected)
      .mockResolvedValueOnce({ status: "AUTHORIZING", login: null });
    await expect(f.service.current(true)).rejects.toMatchObject({
      code: "WALLET_NOT_CONNECTED",
    });
  });
  it("selects each chain's real address without falling back to EVM", async () => {
    const f = fixture();
    const connected = await f.status();
    f.status.mockResolvedValue({
      ...connected,
      addresses: [
        ...connected.addresses,
        { binanceChainId: "CT_501", chainName: "Solana", address: solana },
      ],
    });
    expect(await f.wallet.current("solana")).toMatchObject({
      address: solana,
      scope: "SOLANA:" + solana,
    });
    await f.service.current(false, "solana");
    expect(f.native).toHaveBeenLastCalledWith("solana", solana);
    await f.service.current(false, "bsc");
    expect(f.native).toHaveBeenLastCalledWith("bsc", address, "0x123");
    f.status.mockResolvedValue(connected);
    await expect(f.service.current(false, "solana")).rejects.toMatchObject({
      code: "WALLET_ADDRESS_MISSING",
    });
  });
  it.each([
    [],
    [{ binanceChainId: "56", address: "bad" }],
    [{ binanceChainId: "56", address: "0x" + "0".repeat(40) }],
    [
      { binanceChainId: "56", address },
      { binanceChainId: "56", address: other },
    ],
  ])(
    "rejects missing, malformed or ambiguous BSC addresses (%j)",
    async (...addresses) => {
      const f = fixture();
      f.status.mockResolvedValue({
        status: "CONNECTED",
        login: null,
        addresses,
      });
      await expect(f.service.current()).rejects.toMatchObject({
        code: "WALLET_ADDRESS_MISSING",
      });
      expect(f.native).not.toHaveBeenCalled();
    },
  );
  it("rejects base58 strings that are not 32-byte Solana public keys", async () => {
    const f = fixture();
    f.status.mockResolvedValue({
      status: "CONNECTED",
      addresses: [{ binanceChainId: "CT_501", address: "1".repeat(33) }],
    });
    await expect(f.wallet.current("solana")).rejects.toMatchObject({
      code: "WALLET_ADDRESS_MISSING",
    });
  });
  it("contains unexpected price errors without losing the balance", async () => {
    const f = fixture();
    f.price.mockRejectedValue(new Error("unexpected provider failure"));
    expect(await f.service.current()).toMatchObject({
      bnbPriceUsd: null,
      solPriceUsd: null,
      assets: [{ balance: "1.0", valueUsd: null }],
    });
  });
  it.each(["bsc", "solana"] as const)(
    "isolates unexpected %s quote exceptions, including synchronous throws",
    async (failed) => {
      const f = fixture();
      f.price.mockImplementation((chain) => {
        if (chain === failed) throw new Error("unexpected provider failure");
        return Promise.resolve({
          priceUsd: "600.0",
          answer: 60000000000n,
          decimals: 8,
        });
      });
      expect(await f.service.current()).toMatchObject({
        bnbPriceUsd: failed === "bsc" ? null : "600.0",
        solPriceUsd: failed === "solana" ? null : "600.0",
        assets: [
          { balance: "1.0", valueUsd: failed === "bsc" ? null : "600.0" },
        ],
      });
      expect(f.price.mock.calls).toEqual([
        ["bsc", expect.any(Function)],
        ["solana", expect.any(Function)],
      ]);
    },
  );
  it("starts both quote reads in parallel only after the real balance resolves", async () => {
    const f = fixture();
    const asset = await f.native();
    f.native.mockClear();
    let releaseBalance!: () => void;
    let releaseQuotes!: () => void;
    let bothStarted!: () => void;
    const balanceGate = new Promise<void>((resolve) => {
      releaseBalance = resolve;
    });
    const quoteGate = new Promise<void>((resolve) => {
      releaseQuotes = resolve;
    });
    const started = new Promise<void>((resolve) => {
      bothStarted = resolve;
    });
    f.native.mockImplementation(async () => {
      expect(f.price).not.toHaveBeenCalled();
      await balanceGate;
      return asset;
    });
    f.price.mockImplementation(async () => {
      if (f.price.mock.calls.length === 2) bothStarted();
      await quoteGate;
      return null;
    });
    const pending = f.service.current();
    releaseBalance();
    await started;
    expect(f.price.mock.calls).toEqual([
      ["bsc", expect.any(Function)],
      ["solana", expect.any(Function)],
    ]);
    releaseQuotes();
    expect(await pending).toMatchObject({
      bnbPriceUsd: null,
      solPriceUsd: null,
    });
  });
  it("revalidates the wallet after the price read", async () => {
    const f = fixture();
    f.price.mockImplementation(async () => {
      f.status.mockResolvedValue({ status: "UNCONNECTED", login: null });
      return { priceUsd: "600.0", answer: 60000000000n, decimals: 8 };
    });
    await expect(f.service.current()).rejects.toMatchObject({
      code: "WALLET_NOT_CONNECTED",
    });
  });
  it.each(["TOKEN_RPC_ERROR", "TOKEN_RPC_RATE_LIMITED"])(
    "propagates %s without a previous snapshot rather than returning empty assets",
    async (code) => {
      const f = fixture();
      f.native.mockRejectedValue(new AppError(code, "retry later"));
      await expect(f.service.current()).rejects.toMatchObject({
        code,
      });
      expect(f.price).not.toHaveBeenCalled();
    },
  );
  it.each(["TOKEN_RPC_ERROR", "TOKEN_RPC_RATE_LIMITED"])(
    "returns last-good on %s with original timestamp and 15s backoff, even for fresh",
    async (code) => {
      const f = fixture();
      const now = Date.now();
      jest.spyOn(Date, "now").mockReturnValue(now);
      const first = await f.service.current();
      jest.spyOn(Date, "now").mockReturnValue(now + 180000);
      f.native.mockRejectedValue(new AppError(code, "unavailable"));
      const fallback = await f.service.current();
      expect(fallback).toEqual({ ...first, stale: true, refreshError: code });
      expect(first.stale).toBe(false);
      expect(await f.service.current(true)).toBe(fallback);
      expect(f.native).toHaveBeenCalledTimes(2);
      jest.spyOn(Date, "now").mockReturnValue(now + 195000);
      f.native.mockResolvedValue({ ...first.assets[0], balance: "2.0" });
      const recovered = await f.service.current();
      expect(recovered.assets[0].balance).toBe("2.0");
      expect(recovered).toMatchObject({ stale: false, refreshError: null });
      expect(Date.parse(recovered.fetchedAt)).toBe(now + 195000);
      expect(f.native).toHaveBeenCalledTimes(3);
    },
  );
  it("preserves both chains through a transient BSC failure and status outage", async () => {
    const f = fixture();
    const connected = await f.status();
    f.status.mockResolvedValue({
      ...connected,
      addresses: [
        ...connected.addresses,
        { binanceChainId: "CT_501", address: solana },
      ],
    });
    const bsc = await f.service.current();
    const sol = await f.service.current(false, "solana");
    f.native.mockRejectedValue(new AppError("TOKEN_RPC_ERROR", "unavailable"));
    const failedBsc = await f.service.current(true);
    expect(failedBsc).toEqual({
      ...bsc,
      stale: true,
      refreshError: "TOKEN_RPC_ERROR",
    });
    f.status.mockRejectedValueOnce(
      new AppError("NETWORK_ERROR", "unavailable"),
    );
    await expect(f.service.current(false, "solana")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
    expect(await f.service.current(false, "solana")).toEqual(sol);
    expect(await f.service.current()).toBe(failedBsc);
    expect(f.native).toHaveBeenCalledTimes(3);
  });
  it("invalidates both chain snapshots when connectionVersion changes", async () => {
    const f = fixture();
    let version = 1;
    Object.defineProperty(f.wallet, "connectionVersion", {
      get: () => version,
    });
    await f.service.current();
    version++;
    f.native.mockRejectedValue(new AppError("TOKEN_RPC_ERROR", "unavailable"));
    await expect(f.service.current()).rejects.toMatchObject({
      code: "TOKEN_RPC_ERROR",
    });
  });
  it("does not fall back when identity changes or becomes unavailable during a failing refresh", async () => {
    for (const code of ["WALLET_NOT_CONNECTED", "NETWORK_ERROR"]) {
      const f = fixture();
      await f.service.current();
      f.native.mockImplementation(async () => {
        f.status.mockRejectedValue(new AppError(code, "unavailable"));
        throw new AppError("TOKEN_RPC_ERROR", "unavailable");
      });
      await expect(f.service.current(true)).rejects.toMatchObject({ code });
    }
    const f = fixture();
    await f.service.current();
    f.native.mockImplementation(async () => {
      f.status.mockResolvedValue({
        status: "CONNECTED",
        addresses: [{ binanceChainId: "56", address: other }],
      });
      throw new AppError("TOKEN_RPC_ERROR", "unavailable");
    });
    await expect(f.service.current(true)).rejects.toMatchObject({
      code: "WALLET_CHANGED",
    });
  });
  it("does not conceal malformed balances or configuration errors behind last-good", async () => {
    const f = fixture();
    await f.service.current();
    for (const code of [
      "ASSETS_UNAVAILABLE",
      "TOKEN_RPC_UNSET",
      "TOKEN_RPC_CHAIN_MISMATCH",
    ]) {
      f.native.mockRejectedValue(new AppError(code, "invalid"));
      await expect(f.service.current(true)).rejects.toMatchObject({ code });
    }
  });
  it("coalesces simultaneous balance refreshes", async () => {
    const f = fixture();
    const results = await Promise.all([
      f.service.current(),
      f.service.current(),
      f.service.current(true),
    ]);
    expect(results[0]).toBe(results[1]);
    expect(results[0]).toBe(results[2]);
    expect(f.native).toHaveBeenCalledTimes(1);
  });
  it("invalidates a confirmed address change on the other chain without discarding this chain", async () => {
    const f = fixture();
    const connected = await f.status();
    const addresses = [
      ...connected.addresses,
      { binanceChainId: "CT_501", address: solana },
    ];
    f.status.mockResolvedValue({ ...connected, addresses });
    await f.service.current();
    const sol = await f.service.current(false, "solana");
    f.status.mockResolvedValue({
      ...connected,
      addresses: [{ ...addresses[0], address: other }, addresses[1]],
    });
    expect(await f.service.current(false, "solana")).toEqual(sol);
    f.status.mockResolvedValue({ ...connected, addresses });
    f.native.mockRejectedValue(new AppError("TOKEN_RPC_ERROR", "unavailable"));
    await expect(f.service.current()).rejects.toMatchObject({
      code: "TOKEN_RPC_ERROR",
    });
    expect(await f.service.current(false, "solana")).toEqual(sol);
  });
  it("fresh re-reads balance even if a price-only refresh is already in flight", async () => {
    const f = fixture();
    await f.service.current();
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    f.price.mockImplementation(async () => {
      started();
      await gate;
      return null;
    });
    const cachedRead = f.service.current();
    await ready;
    const freshRead = f.service.current(true);
    release();
    await Promise.all([cachedRead, freshRead]);
    expect(f.native).toHaveBeenCalledTimes(2);
  });
  it("retries 15s after a failed early fresh refresh without waiting for the original balance TTL", async () => {
    const f = fixture();
    const now = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(now);
    const first = await f.service.current();
    f.native.mockRejectedValueOnce(
      new AppError("TOKEN_RPC_ERROR", "unavailable"),
    );
    expect(await f.service.current(true)).toEqual({
      ...first,
      stale: true,
      refreshError: "TOKEN_RPC_ERROR",
    });
    jest.spyOn(Date, "now").mockReturnValue(now + 15000);
    await f.service.current();
    expect(f.native).toHaveBeenCalledTimes(3);
  });
  it("keeps the original balance age across repeated failures, expiry and backoff", async () => {
    jest.useFakeTimers({ now: new Date("2026-11-28T00:00:00Z") });
    try {
      const f = fixture();
      const first = await f.service.current();
      f.native.mockRejectedValue(
        new AppError("TOKEN_RPC_ERROR", "unavailable"),
      );
      // An early manual failure is stale even before the age limit.
      jest.advanceTimersByTime(1000);
      expect(await f.service.current(true)).toMatchObject({
        fetchedAt: first.fetchedAt,
        stale: true,
        refreshError: "TOKEN_RPC_ERROR",
        maxAgeMs: 180_000,
      });
      // A later failure's backoff spans the exact max-age boundary.
      jest.advanceTimersByTime(178999);
      await f.service.current(true);
      const reads = f.native.mock.calls.length;
      jest.advanceTimersByTime(1);
      const expired = await f.service.current();
      expect(f.native).toHaveBeenCalledTimes(reads);
      expect(expired).toMatchObject({
        fetchedAt: first.fetchedAt,
        stale: true,
      });
      expect(Date.now() - Date.parse(expired.fetchedAt)).toBe(expired.maxAgeMs);
      jest.advanceTimersByTime(15_000);
      f.native.mockRejectedValue(
        new AppError("TOKEN_RPC_RATE_LIMITED", "unavailable"),
      );
      expect(await f.service.current()).toMatchObject({
        fetchedAt: first.fetchedAt,
        stale: true,
        refreshError: "TOKEN_RPC_RATE_LIMITED",
      });
      jest.advanceTimersByTime(3600_000);
      const historical = await f.service.current();
      expect(historical.fetchedAt).toBe(first.fetchedAt);
      expect(historical.stale).toBe(true);
      expect(historical.assets).toEqual(first.assets);
      expect(Date.now()).toBeGreaterThan(
        Date.parse(historical.fetchedAt) + historical.maxAgeMs!,
      );
    } finally {
      jest.useRealTimers();
    }
  });
  it("price-only reads preserve balance time and never retain a failed quote as zero or last-good price", async () => {
    jest.useFakeTimers({ now: new Date("2026-11-28T00:00:00Z") });
    try {
      const f = fixture();
      f.price.mockResolvedValue({
        priceUsd: "600.0",
        answer: 60000000000n,
        decimals: 8,
      });
      const first = await f.service.current();
      expect(first.assets[0].valueUsd).toBe("600.0");
      jest.advanceTimersByTime(179999);
      f.price.mockRejectedValue(new Error("isolated price failure"));
      expect(await f.service.current()).toMatchObject({
        fetchedAt: first.fetchedAt,
        stale: false,
        refreshError: null,
        maxAgeMs: 180_000,
        bnbPriceUsd: null,
        solPriceUsd: null,
        assets: [{ balance: "1.0", valueUsd: null }],
      });
      expect(f.native).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(1);
      expect(await f.service.current()).toMatchObject({
        stale: false,
        refreshError: null,
      });
      expect(f.native).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
