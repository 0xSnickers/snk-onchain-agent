import { Controller, Get, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { setupApp } from "../src/common/setup-app";
import { env } from "../src/config/env";

jest.mock("../src/config/env", () => ({
  env: { port: 9010, publicOrigin: null },
}));

@Controller("probe")
class AccessProbeController {
  @Get()
  probe() {
    return { fixture: true };
  }
}

describe.each([
  { mode: "local", publicOrigin: null, host: "127.0.0.1:9010" },
  {
    mode: "deployment",
    publicOrigin: "http://192.168.142.130",
    host: "192.168.142.130",
  },
  {
    mode: "deployment with explicit port",
    publicOrigin: "https://deploy.example:9443",
    host: "deploy.example:9443",
  },
])("$mode Host/Origin boundary (no business providers)", (config) => {
  let app: INestApplication;
  beforeAll(async () => {
    env.publicOrigin = config.publicOrigin;
    const module = await Test.createTestingModule({
      controllers: [AccessProbeController],
    }).compile();
    app = module.createNestApplication({ logger: false });
    setupApp(app);
    await app.listen(0, "127.0.0.1");
  });
  afterAll(async () => {
    await app?.close();
    env.publicOrigin = null;
  });

  const get = (host = config.host) =>
    request(app.getHttpServer()).get("/api/v1/probe").set("Host", host);
  const denied = (response: request.Response) => {
    expect(response.body).toEqual({
      code: "LOCAL_ONLY",
      message: "Local requests only",
      data: null,
    });
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  };

  it.each(["127.0.0.1", "localhost", "127.0.0.1:9010", "localhost:43123"])(
    "allows container health-check authority %s without Origin",
    async (host) => {
      const response = await get(host).expect(200);
      expect(response.body).toEqual({
        code: 0,
        message: "OK",
        data: { fixture: true },
      });
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    },
  );

  it("allows only the configured external authority", async () => {
    if (config.publicOrigin) await get().expect(200);
    else denied(await get("192.168.142.130").expect(403));
    for (const host of ["public.example", "192.168.142.131", "localhost.evil.example"]) {
      denied(await get(host).expect(403));
    }
    if (config.publicOrigin) {
      const wrongPort = config.host.includes(":")
        ? config.host.split(":")[0]
        : `${config.host}:9010`;
      denied(await get(wrongPort).expect(403));
    }
  });

  it.each(["localhost", "127.0.0.1"])(
    "retains all development origins for %s",
    async (host) => {
      for (const port of [5173, 8081, 9010]) {
        const origin = `http://${host}:${port}`;
        const response = await get().set("Origin", origin).expect(200);
        expect(response.headers["access-control-allow-origin"]).toBe(origin);
        expect(response.headers.vary).toContain("Origin");
      }
    },
  );

  it("accepts the exact public origin only in deployment mode", async () => {
    const origin = config.publicOrigin || "http://192.168.142.130";
    const response = await get().set("Origin", origin);
    if (config.publicOrigin) {
      expect(response.status).toBe(200);
      expect(response.headers["access-control-allow-origin"]).toBe(origin);
    } else {
      expect(response.status).toBe(403);
      denied(response);
    }
  });

  it.each([
    "https://untrusted.example",
    "http://localhost:9999",
    "https://localhost:5173",
    "http://192.168.142.130.evil.example",
    "null",
    "",
  ])("rejects non-whitelisted Origin %s", async (origin) => {
    denied(await get().set("Origin", origin).expect(403));
  });

  it("requires an exact public Origin including scheme and port", async () => {
    if (!config.publicOrigin) return;
    for (const origin of [
      config.publicOrigin.replace(/^https?/, (scheme) => scheme === "http" ? "https" : "http"),
      `${config.publicOrigin}/`,
    ]) {
      denied(await get().set("Origin", origin).expect(403));
    }
  });

  it("does not trust forwarded headers to bypass the Host check", async () => {
    denied(await get("untrusted.example")
      .set("Origin", config.publicOrigin || "http://localhost:5173")
      .set("X-Forwarded-Host", config.host)
      .set("X-Forwarded-Proto", "http")
      .expect(403));
  });

  it("allows whitelisted preflight and rejects other preflight requests", async () => {
    const origin = config.publicOrigin || "http://localhost:5173";
    const preflight = () => request(app.getHttpServer())
      .options("/api/v1/probe").set("Host", config.host);
    const response = await preflight().set("Origin", origin)
      .set("Access-Control-Request-Method", "POST").expect(204);
    expect(response.headers["access-control-allow-origin"]).toBe(origin);
    expect(response.headers["access-control-allow-methods"]).toContain("POST");
    denied(await preflight().set("Origin", "https://untrusted.example").expect(403));
  });

  it("keeps the internal api/v1 prefix", async () => {
    await request(app.getHttpServer())
      .get("/snk-onchain-agent/api/v1/probe")
      .set("Host", config.host).expect(404);
  });
});
