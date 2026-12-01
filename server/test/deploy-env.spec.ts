jest.mock("dotenv/config", () => ({}));
import { readEnv } from "../src/config/env";

describe("deployment environment (isolated process environment)", () => {
  beforeEach(() => {
    jest.replaceProperty(process, "env", {
      DATABASE_URL: "postgresql://fixture:fixture@localhost/fixture",
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it("defaults to loopback with no public origin", () => {
    expect(readEnv()).toMatchObject({
      port: 9010,
      bind: "127.0.0.1",
      publicOrigin: null,
    });
  });

  it.each(["127.0.0.1", "0.0.0.0"])("accepts APP_BIND=%s", (bind) => {
    process.env.APP_BIND = bind;
    expect(readEnv().bind).toBe(bind);
  });

  it.each(["localhost", "::", "192.168.142.130", "invalid"])(
    "rejects unsupported APP_BIND=%s",
    (bind) => {
      process.env.APP_BIND = bind;
      expect(() => readEnv()).toThrow("Invalid APP_BIND");
    },
  );

  it.each([
    "http://192.168.142.130",
    "https://deploy.example",
    "https://deploy.example:9443",
  ])("accepts a public HTTP(S) origin %s", (origin) => {
    process.env.APP_PUBLIC_ORIGIN = origin;
    expect(readEnv().publicOrigin).toBe(origin);
  });

  it.each([
    "*",
    "deploy.example",
    "ftp://deploy.example",
    "http://deploy.example/",
    "http://deploy.example/snk-onchain-agent",
    "http://deploy.example?query=1",
    "http://deploy.example#fragment",
    "http://fixture:fixture@deploy.example",
  ])("rejects non-origin APP_PUBLIC_ORIGIN=%s", (origin) => {
    process.env.APP_PUBLIC_ORIGIN = origin;
    expect(() => readEnv()).toThrow("Invalid APP_PUBLIC_ORIGIN");
  });
});
