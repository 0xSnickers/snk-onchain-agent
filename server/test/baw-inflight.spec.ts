import { execFile } from "node:child_process";
import { BawService } from "../src/modules/wallet/baw.service";

jest.mock("node:child_process", () => ({ execFile: jest.fn() }));
const execute = execFile as unknown as jest.Mock;

describe("baw read-only in-flight sharing", () => {
  beforeEach(() => {
    execute.mockReset();
    execute.mockImplementation((_path, _args, _options, callback) => {
      setImmediate(() =>
        callback(null, JSON.stringify({ success: true, data: {} })),
      );
    });
  });

  it.each(["status", "address"] as const)(
    "shares concurrent %s and releases settled entries",
    async (command) => {
      const baw = new BawService();
      await Promise.all([baw.run(command), baw.run(command), baw.run(command)]);
      expect(execute).toHaveBeenCalledTimes(1);
      await baw.run(command);
      expect(execute).toHaveBeenCalledTimes(2);
    },
  );

  it("does not merge different commands, auth, or independent abort signals", async () => {
    const baw = new BawService();
    await Promise.all([
      baw.run("status"),
      baw.run("address"),
      baw.run("signin"),
      baw.run("signin"),
      baw.run("status", undefined, new AbortController().signal),
      baw.run("status", undefined, new AbortController().signal),
    ]);
    expect(execute).toHaveBeenCalledTimes(6);
  });

  it("releases failed reads so a subsequent request can recover", async () => {
    execute.mockImplementationOnce((_path, _args, _options, callback) => {
      setImmediate(() => callback(new Error("fixture failure"), "invalid"));
    });
    const baw = new BawService();
    const failed = await Promise.allSettled([
      baw.run("status"),
      baw.run("status"),
    ]);
    expect(failed.every((r) => r.status === "rejected")).toBe(true);
    expect(execute).toHaveBeenCalledTimes(1);
    await expect(baw.run("status")).resolves.toEqual({});
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it.each(["signin", "verify", "signout"] as const)(
    "isolates reads across %s boundaries and late completion",
    async (auth) => {
      const callbacks: Array<(error: null, stdout: string) => void> = [];
      execute.mockImplementation((_path, _args, _options, callback) =>
        callbacks.push(callback),
      );
      const baw = new BawService();
      const prior = baw.run("status");
      const transition = baw.run(
        auth,
        auth === "verify" ? "fixture-qr" : undefined,
      );
      const during = baw.run("status");
      expect(execute).toHaveBeenCalledTimes(3);
      const finish = (index: number) =>
        callbacks[index](null, JSON.stringify({ success: true, data: {} }));
      finish(0);
      await prior;
      expect(baw.run("status")).toBe(during);
      finish(1);
      await transition;
      const after = baw.run("status");
      expect(execute).toHaveBeenCalledTimes(4);
      finish(2);
      await during;
      expect(baw.run("status")).toBe(after);
      finish(3);
      await after;
    },
  );
});
