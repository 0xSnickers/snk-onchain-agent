import { walletFixture } from "./wallet.fixture";
import { AppError } from "../src/common/http";
import { commandArgs } from "../src/modules/wallet/command-args";

describe("real wallet connection state machine (controlled CLI)", () => {
  afterEach(() => jest.restoreAllMocks());
  it("projects only pairing fields and keeps status responsive while verifying", async () => {
    const f = walletFixture();
    expect(await f.service.status()).toEqual({
      status: "UNCONNECTED",
      login: null,
    });
    expect(await f.service.signin()).toEqual({
      status: "AUTHORIZING",
      login: { ...f.login, state: "WAITING" },
    });
    expect(f.run).toHaveBeenCalledWith(
      "verify",
      f.login.qrCodeId,
      expect.any(AbortSignal),
    );
    expect((await f.service.status()).status).toBe("AUTHORIZING");
    await expect(f.service.connected()).rejects.toMatchObject({
      code: "WALLET_NOT_CONNECTED",
    });
    await f.service.signin();
    expect(f.run.mock.calls.filter(([c]) => c === "verify")).toHaveLength(1);
    f.connect();
    expect((await f.service.status()).status).toBe("AUTHORIZING");
    f.resolve({ status: "SUCCESS", token: "secret" });
    await new Promise(setImmediate);
    expect(await f.service.status()).toEqual({
      status: "CONNECTED",
      login: { ...f.login, state: "VERIFIED" },
      addresses: [
        { binanceChainId: "56", chainName: "BSC", address: f.address },
      ],
    });
  });
  it("never infers CONNECTED from verify success", async () => {
    const f = walletFixture();
    await f.service.signin();
    f.resolve({ status: "SUCCESS" });
    await new Promise(setImmediate);
    expect((await f.service.status()).status).toBe("UNCONNECTED");
  });
  it("shows real failure and allows a new signin without verifying the stale code again", async () => {
    const f = walletFixture();
    await f.service.signin();
    f.reject(
      new AppError(
        "AUTH_REJECTED",
        "QR code does not exist or expired, please try a new code or restart the log in process.",
      ),
    );
    await new Promise(setImmediate);
    expect((await f.service.status()).login).toMatchObject({
      state: "FAILED",
      errorCode: "AUTH_REJECTED",
      error: expect.stringContaining("QR code does not exist"),
    });
    expect(f.run.mock.calls.filter(([c]) => c === "verify")).toHaveLength(1);
    f.service.onModuleDestroy();
  });
  it("expires, aborts and replaces a pairing; stale completion cannot overwrite the new one", async () => {
    const f = walletFixture();
    const now = Date.now();
    await f.service.signin();
    const signal = (
      f.run.mock.calls.find(([c]) => c === "verify") as unknown as [
        string,
        string,
        AbortSignal,
      ]
    )[2];
    jest.spyOn(Date, "now").mockReturnValue(now + 301000);
    expect((await f.service.status()).login?.state).toBe("EXPIRED");
    expect(signal.aborted).toBe(true);
    f.login.expireAt = String(now + 600000);
    f.login.qrCodeId = "new-qr";
    expect((await f.service.signin()).login?.qrCodeId).toBe("new-qr");
    expect(f.run.mock.calls.filter(([c]) => c === "verify")).toHaveLength(2);
    f.resolve({ status: "SUCCESS" });
    await new Promise(setImmediate);
    expect((await f.service.status()).login?.qrCodeId).toBe("new-qr");
  });
  it("retains a valid pairing and explicit status error during a provider outage", async () => {
    const f = walletFixture();
    await f.service.signin();
    f.run.mockRejectedValueOnce(
      new AppError("NETWORK_ERROR", "network unavailable"),
    );
    expect(await f.service.status()).toMatchObject({
      status: "AUTHORIZING",
      login: { state: "WAITING" },
      statusError: { code: "NETWORK_ERROR", message: "network unavailable" },
    });
    f.service.onModuleDestroy();
  });
  it("signout cancels pending verify and ignores its late result", async () => {
    const f = walletFixture();
    await f.service.signin();
    expect(await f.service.signout()).toEqual({
      status: "UNCONNECTED",
      login: null,
    });
    f.resolve({ status: "SUCCESS" });
    await new Promise(setImmediate);
    expect(await f.service.status()).toEqual({
      status: "UNCONNECTED",
      login: null,
    });
    expect(commandArgs("signout")).toEqual(["auth", "signout", "--json"]);
  });
  it.each([
    "http://web3.binance.com/en/agent-login",
    "https://evil.example/en/agent-login",
    "https://web3.binance.com/en/agent-login?sessionToken=secret",
  ])("rejects untrusted login URL %s", async (url) => {
    const f = walletFixture();
    f.login.urlForWeb = url;
    await expect(f.service.signin()).rejects.toMatchObject({
      code: "INVALID_LOGIN_URL",
    });
    expect(f.run.mock.calls.some(([c]) => c === "verify")).toBe(false);
  });
  it("preserves the current official App QR URL and alphanumeric pairing code verbatim", async () => {
    const f = walletFixture();
    f.login.urlForWeb = "https://app.binance.com/uni-qr/FixtureQr";
    f.login.pairingCode = "A1b2C3";
    expect((await f.service.signin()).login).toMatchObject({
      urlForWeb: f.login.urlForWeb,
      pairingCode: "A1b2C3",
    });
    await f.service.onModuleDestroy();
  });
  it("propagates signin failure and releases the start lock", async () => {
    const f = walletFixture();
    f.run.mockRejectedValueOnce(
      new AppError("NETWORK_ERROR", "network unavailable"),
    );
    await expect(f.service.signin()).rejects.toThrow("network unavailable");
    await expect(f.service.signin()).resolves.toMatchObject({
      status: "AUTHORIZING",
    });
    f.service.onModuleDestroy();
  });
});
