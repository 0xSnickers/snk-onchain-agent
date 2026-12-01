import { ChainlinkPriceProvider } from "../src/modules/wallet/chainlink-price.provider";
import { walletFixture } from "./wallet.fixture";
import { AppError } from "../src/common/http";
import { ConnectedWalletService } from "../src/modules/wallet/connected-wallet.service";
import { ConnectedHoldingsProvider } from "../src/modules/wallet/connected-holdings.provider";
import { HoldingsService } from "../src/modules/wallet/holdings.service";

describe("connected status snapshot lifecycle", () => {
  let now: number;
  beforeEach(() => {
    now = Date.now();
    jest.spyOn(Date, "now").mockImplementation(() => now);
  });
  afterEach(() => jest.restoreAllMocks());
  const count = (f: ReturnType<typeof walletFixture>, command: string) =>
    f.run.mock.calls.filter(([c]) => c === command).length;

  it("shares the complete status/address read and expires after two seconds without sliding TTL", async () => {
    const f = walletFixture();
    f.connect();
    await Promise.all([
      f.service.status(),
      f.service.status(),
      f.service.connected(),
    ]);
    expect(count(f, "status")).toBe(1);
    expect(count(f, "address")).toBe(1);
    now += 1999;
    await f.service.status();
    expect(count(f, "status")).toBe(1);
    now++;
    await f.service.status();
    expect(count(f, "status")).toBe(2);
    expect(count(f, "address")).toBe(2);
  });

  it.each(["UNCONNECTED", "CREATING", "invalid"])(
    "clears connected addresses on observed %s and never caches a failure",
    async (state) => {
      const f = walletFixture();
      f.connect();
      await f.service.status();
      now += 2000;
      f.run.mockResolvedValueOnce({ status: state });
      const result = f.service.status();
      if (state === "invalid")
        await expect(result).rejects.toMatchObject({
          code: "WALLET_UNAVAILABLE",
        });
      else
        await expect(result).resolves.toEqual({ status: state, login: null });
      expect(count(f, "address")).toBe(1);
      expect((await f.service.status()).status).toBe("CONNECTED");
      expect(count(f, "address")).toBe(2);
    },
  );

  it("does not mask status/address failures with an expired snapshot", async () => {
    const f = walletFixture();
    f.connect();
    await f.service.status();
    now += 2000;
    f.run.mockRejectedValueOnce(new AppError("NETWORK_ERROR", "unavailable"));
    await expect(f.service.status()).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
    f.run
      .mockResolvedValueOnce({ status: "CONNECTED" })
      .mockResolvedValueOnce({});
    await expect(f.service.status()).rejects.toMatchObject({
      code: "WALLET_ADDRESS_MISSING",
    });
    expect((await f.service.status()).addresses).toHaveLength(1);
  });

  it("invalidates immediately at signin, verify completion and signout without waiting for TTL", async () => {
    const f = walletFixture();
    f.connect();
    await f.service.status();
    await f.service.signin();
    expect((await f.service.status()).status).toBe("AUTHORIZING");
    f.resolve({ status: "SUCCESS" });
    await new Promise(setImmediate);
    expect((await f.service.status()).status).toBe("CONNECTED");
    expect(count(f, "address")).toBe(2);
    await f.service.signout();
    expect(await f.service.status()).toEqual({
      status: "UNCONNECTED",
      login: null,
    });
    expect(count(f, "address")).toBe(2);
  });

  it("invalidates ALREADY_CONNECTED signin and failed signout too", async () => {
    const f = walletFixture();
    f.connect();
    await f.service.status();
    f.run.mockResolvedValueOnce({ status: "ALREADY_CONNECTED" });
    expect((await f.service.signin()).status).toBe("CONNECTED");
    expect(count(f, "address")).toBe(2);
    f.run.mockRejectedValueOnce(new AppError("NETWORK_ERROR", "unavailable"));
    await expect(f.service.signout()).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
    await f.service.status();
    expect(count(f, "address")).toBe(3);
  });

  it("rejects a late address result from before signout and cannot repopulate cache", async () => {
    const f = walletFixture();
    f.connect();
    let finish!: (v: unknown) => void;
    f.run.mockResolvedValueOnce({ status: "CONNECTED" }).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const old = f.service.status();
    const rejected = expect(old).rejects.toMatchObject({
      code: "WALLET_CHANGED",
    });
    await new Promise(setImmediate);
    await f.service.signout();
    finish({
      addresses: [
        { binanceChainId: "56", chainName: "BSC", address: f.address },
      ],
    });
    await rejected;
    expect(await f.service.status()).toEqual({
      status: "UNCONNECTED",
      login: null,
    });
  });

  function holdingsFixture() {
    const f = walletFixture();
    f.connect();
    const wallet = new ConnectedWalletService(f.service);
    const native = jest
      .fn()
      .mockResolvedValue({ kind: "NATIVE", symbol: "BNB", balance: "1.0" });
    const holdings = new HoldingsService(
      wallet,
      {
        native,
        bscBlock: jest.fn().mockResolvedValue("0x123"),
      } as unknown as ConnectedHoldingsProvider,
      {
        quote: jest.fn().mockResolvedValue(null),
      } as unknown as ChainlinkPriceProvider,
    );
    return { ...f, native, holdings };
  }

  it("keeps execution's sequential status/address checks fresh even within the home TTL", async () => {
    const f = walletFixture();
    f.connect();
    await f.service.status();
    await f.service.withExecution(async () => {
      await f.service.status();
      await f.service.status();
      expect(count(f, "status")).toBe(3);
      expect(count(f, "address")).toBe(3);
    });
    await f.service.status();
    expect(count(f, "status")).toBe(4);
  });

  it("reuses the snapshot for native RPC and 3 minute holdings cache while still checking connection", async () => {
    const f = holdingsFixture();
    await Promise.all([
      f.service.status(),
      f.holdings.current(),
      f.service.connected(),
    ]);
    expect(count(f, "status")).toBe(1);
    expect(count(f, "address")).toBe(1);
    now += 2000;
    await f.holdings.current();
    expect(count(f, "status")).toBe(2);
    expect(f.native).toHaveBeenCalledTimes(1);
    await f.service.signout();
    await expect(f.holdings.current()).rejects.toMatchObject({
      code: "WALLET_NOT_CONNECTED",
    });
  });

  it.each(["disconnect", "switch"])(
    "rechecks after a slow RPC and rejects %s",
    async (change) => {
      const f = holdingsFixture();
      f.native.mockImplementationOnce(async () => {
        now += 2000;
        if (change === "disconnect")
          f.run.mockResolvedValueOnce({ status: "UNCONNECTED" });
        else
          f.run
            .mockResolvedValueOnce({ status: "CONNECTED" })
            .mockResolvedValueOnce({
              addresses: [
                {
                  binanceChainId: "56",
                  chainName: "BSC",
                  address: "0x" + "34".repeat(20),
                },
              ],
            });
        return { kind: "NATIVE", symbol: "BNB", balance: "1.0" };
      });
      await expect(f.holdings.current()).rejects.toMatchObject({
        code:
          change === "disconnect" ? "WALLET_NOT_CONNECTED" : "WALLET_CHANGED",
      });
      expect(count(f, "status")).toBe(2);
    },
  );

  it("rejects results spanning signout/reconnect to the same wallet and drops its old balance cache", async () => {
    const f = holdingsFixture();
    await f.holdings.current();
    await f.service.signout();
    f.connect();
    await f.holdings.current();
    expect(f.native).toHaveBeenCalledTimes(2);
    f.native.mockImplementationOnce(async () => {
      await f.service.signout();
      f.connect();
      return { kind: "NATIVE", symbol: "BNB", balance: "2.0" };
    });
    await expect(f.holdings.current(true)).rejects.toMatchObject({
      code: "WALLET_CHANGED",
    });
  });
  it("fails a transient status read without changing connectionVersion or losing last-good", async () => {
    const f = holdingsFixture();
    const first = await f.holdings.current();
    const version = f.service.connectionVersion;
    now += 2000;
    f.run.mockRejectedValueOnce(new AppError("NETWORK_ERROR", "unavailable"));
    await expect(f.holdings.current()).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
    expect(f.service.connectionVersion).toBe(version);
    expect(await f.holdings.current()).toEqual(first);
    expect(f.native).toHaveBeenCalledTimes(1);
    now += 180000;
    f.native.mockRejectedValue(new AppError("TOKEN_RPC_ERROR", "unavailable"));
    const lastGood = await f.holdings.current();
    expect(lastGood).toEqual({
      ...first,
      stale: true,
      refreshError: "TOKEN_RPC_ERROR",
      maxAgeMs: 180000,
    });
    expect(lastGood.bnbPriceUsd).toBeNull();
    expect(lastGood.solPriceUsd).toBeNull();
    expect(lastGood.assets[0].valueUsd).toBeNull();
    expect(first.stale).toBe(false);
    expect(first.refreshError).toBeNull();
  });
});
