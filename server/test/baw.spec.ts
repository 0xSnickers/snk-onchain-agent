import { execFile } from "node:child_process";
import { BawService } from "../src/modules/wallet/baw.service";
import { walletMessage } from "../src/modules/wallet/baw-error";
jest.mock("node:child_process", () => ({ execFile: jest.fn() }));
const execute = execFile as unknown as jest.Mock;
describe("baw child process boundary", () => {
  afterEach(() => jest.restoreAllMocks());
  function result(value: unknown, error: unknown = null) {
    execute.mockImplementation((_path, _args, _options, callback) => {
      setImmediate(() =>
        callback(error, JSON.stringify(value), "never-log-stderr"),
      );
    });
  }
  it("uses asynchronous execFile without a shell, and a long bounded verify timeout", async () => {
    result({ success: true, data: { status: "SUCCESS" } });
    const signal = new AbortController().signal;
    await expect(
      new BawService().run("verify", "fixture-qr", signal),
    ).resolves.toEqual({ status: "SUCCESS" });
    expect(execute).toHaveBeenCalledWith(
      expect.any(String),
      ["auth", "verify", "--qrCodeId", "fixture-qr", "--json"],
      expect.objectContaining({ timeout: 310000, signal }),
      expect.any(Function),
    );
    expect(execute.mock.calls.at(-1)?.[2].shell).toBeUndefined();
  });
  it("keeps genuine CLI errors, even with a nonzero child exit, without logging raw auth output", async () => {
    const log = jest.spyOn(console, "log"),
      warn = jest.spyOn(console, "warn"),
      error = jest.spyOn(console, "error");
    result(
      {
        success: false,
        error: {
          name: "AUTH_REJECTED",
          message: "QR code does not exist or expired",
        },
        sessionToken: "secret",
      },
      { code: 1 },
    );
    await expect(new BawService().run("signin")).rejects.toMatchObject({
      code: "AUTH_REJECTED",
      message: "QR code does not exist or expired",
    });
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
  it.each([{}, { success: "true", data: {} }, { success: true, data: null }])(
    "rejects malformed CLI envelopes %j",
    async (value) => {
      result(value);
      await expect(new BawService().run("status")).rejects.toMatchObject({
        code: "WALLET_UNAVAILABLE",
      });
    },
  );
  it("does not trust partial stdout after a child timeout", async () => {
    result({ success: true, data: { orderId: "fixture" } }, { killed: true });
    await expect(new BawService().run("status")).rejects.toMatchObject({
      code: "WALLET_UNAVAILABLE",
    });
  });
  it("removes embedded credential values and complete upstream URLs from errors", () => {
    const message = walletMessage(
      "network failed https://rpc.invalid/path?key=private sessionToken=abc clientId=def token=ghi Bearer jkl",
    );
    for (const secret of ["rpc.invalid", "private", "abc", "def", "ghi", "jkl"])
      expect(message).not.toContain(secret);
    expect(walletMessage("Insufficient balance")).toBe("Insufficient balance");
    const quoted = walletMessage(
      'sessionToken="alpha beta" client_id="gamma delta" mnemonic: one two three',
    );
    for (const part of [
      "alpha",
      "beta",
      "gamma",
      "delta",
      "one",
      "two",
      "three",
    ])
      expect(quoted).not.toContain(part);
  });
});
