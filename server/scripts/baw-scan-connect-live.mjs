// Read-only live acceptance plus an unsigned auth pairing. Never sends a trade or signs out.
import { createRequire } from "node:module";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
const require = createRequire(import.meta.url);
require("reflect-metadata");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
process.chdir(resolve(root, "server"));
const { NestFactory } = require("@nestjs/core");
const { Controller, Get, Module, Inject } = require("@nestjs/common");
const { WalletModule } = require("../dist/modules/wallet/wallet.module.js");
const { PrismaService } = require("../dist/prisma/prisma.service.js");
const { setupApp } = require("../dist/common/setup-app.js");
const { walletError } = require("../dist/modules/wallet/baw-error.js");
const output = resolve(root, "logs/server-baw-scan-connect-live.json");
const report = {
  startedAt: new Date().toISOString(),
  mode: "isolated-loopback-api-real-baw-no-trades",
  existingServices: {},
  checks: [],
  externalFailures: [],
  localFailures: [],
  tradeSubmitted: false,
};
const persist = async () => {
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + "\n");
};
class LiveHealth {
  constructor(db) {
    this.db = db;
  }
  async health() {
    await this.db.$queryRawUnsafe("SELECT 1");
    return { status: "ok", database: "connected" };
  }
}
Inject(PrismaService)(LiveHealth, undefined, 0);
Controller("health")(LiveHealth);
Get()(
  LiveHealth.prototype,
  "health",
  Object.getOwnPropertyDescriptor(LiveHealth.prototype, "health"),
);
class LiveModule {}
Module({
  imports: [WalletModule],
  controllers: [LiveHealth],
  providers: [PrismaService],
})(LiveModule);
let app;
const request = async (base, path, method = "GET") => {
  const start = performance.now();
  const response = await fetch(`${base}/api/v1/${path}`, {
    method,
    signal: AbortSignal.timeout(30000),
    headers: {
      Origin: "http://127.0.0.1:8081",
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
    },
    ...(method === "POST" ? { body: "{}" } : {}),
  });
  const json = await response.json();
  return {
    http: response.status,
    milliseconds: Math.round(performance.now() - start),
    json,
  };
};
try {
  for (const port of [8081, 9010]) {
    try {
      const response = await fetch(
        `http://127.0.0.1:${port}/${port === 9010 ? "api/v1/health" : ""}`,
        { signal: AbortSignal.timeout(10000) },
      );
      report.existingServices[port] = {
        reachable: true,
        http: response.status,
      };
    } catch {
      report.existingServices[port] = { reachable: false };
    }
  }
  try {
    const prior = await request("http://127.0.0.1:9010", "wallet/status");
    report.existingApiWalletStatus = {
      http: prior.http,
      status: prior.json.data?.status ?? null,
    };
  } catch {
    report.existingApiWalletStatus = { reachable: false };
  }
  app = await NestFactory.create(LiveModule, { logger: false });
  setupApp(app);
  await app.listen(0, "127.0.0.1");
  // Test atomic replay protection on disposable rows only, without migrations or any CLI trade.
  const {
    MarketSwapRepository,
  } = require("../dist/modules/market/market-swap.repository.js");
  const db = app.get(PrismaService);
  const repository = new MarketSwapRepository(db);
  const fixtureScope = `EVM:0x${randomBytes(20).toString("hex")}`;
  let fixtureId;
  try {
    const fixture = {
      chain: "bsc",
      tokenAddress: `0x${randomBytes(20).toString("hex")}`,
      payAsset: "BNB",
      amount: "0.001",
      confirmationText: "确认兑换 0.001 BNB",
    };
    const attempts = await Promise.allSettled([
      repository.consume(fixtureScope, fixture),
      repository.consume(fixtureScope, fixture),
    ]);
    const consumed = attempts.filter((r) => r.status === "fulfilled");
    fixtureId = consumed[0]?.value;
    const refused = attempts.filter(
      (r) => r.status === "rejected" && r.reason?.code === "CONFIRM_CONSUMED",
    );
    report.databaseFixture = {
      isolatedDisposableRows: true,
      atomicWinners: consumed.length,
      duplicateRejections: refused.length,
      passed: consumed.length === 1 && refused.length === 1,
    };
    if (!report.databaseFixture.passed)
      throw new Error("Atomic confirmation consumption failed");
    await repository.unknown(
      fixtureId,
      new Error("Isolated interrupted submission fixture"),
    );
    try {
      await new MarketSwapRepository(db).consume(fixtureScope, fixture);
      throw new Error("Replay unexpectedly permitted");
    } catch (error) {
      if (error.code !== "CONFIRM_CONSUMED") throw error;
    }
    report.databaseFixture.unknownReplayRejectedAcrossInstances = true;
  } finally {
    if (fixtureId)
      await db.agentRun.deleteMany({
        where: {
          id: fixtureId,
          walletScope: fixtureScope,
          kind: "MARKET_SWAP",
        },
      });
  }
  const base = await app.getUrl();
  report.isolatedPort = app.getHttpServer().address().port;
  const status = await request(base, "wallet/status");
  report.checks.push({
    name: "initial-real-wallet-status",
    http: status.http,
    status: status.json.data?.status ?? null,
    milliseconds: status.milliseconds,
  });
  if (status.http !== 200) throw new Error("Initial wallet status unavailable");
  if (status.json.data.status === "CONNECTED") {
    report.pairing = {
      skipped: true,
      reason: "Already connected; existing session preserved",
    };
  } else {
    const signin = await request(base, "wallet/signin", "POST");
    const login = signin.json.data?.login;
    let url;
    try {
      url = new URL(login?.urlForWeb);
    } catch {
      /* The pairing may be absent in a genuine failure response. */
    }
    report.pairing = {
      http: signin.http,
      state: login?.state ?? null,
      urlForWebPresent: typeof login?.urlForWeb === "string",
      urlHost: url?.hostname ?? null,
      pairingCodePresent: typeof login?.pairingCode === "string",
      qrCodeIdPresent: typeof login?.qrCodeId === "string",
      expireAt: login?.expireAt ?? null,
      sensitiveFieldsReturned:
        /sessionToken|clientId|accessToken|refreshToken|privateKey/i.test(
          JSON.stringify(signin.json),
        ),
      ...(signin.http !== 201
        ? { error: { code: signin.json.code, message: signin.json.message } }
        : {}),
    };
    if (signin.http !== 201) {
      report.externalFailures.push({
        phase: "signin",
        code: signin.json.code,
        message: signin.json.message,
      });
    } else {
      const started = Date.now();
      let polls = 0,
        healthMaxMs = 0,
        statusMaxMs = 0;
      do {
        const [health, current] = await Promise.all([
          request(base, "health"),
          request(base, "wallet/status"),
        ]);
        polls++;
        healthMaxMs = Math.max(healthMaxMs, health.milliseconds);
        statusMaxMs = Math.max(statusMaxMs, current.milliseconds);
        report.polling = {
          polls,
          elapsedMs: Date.now() - started,
          healthMaxMs,
          statusMaxMs,
          healthHttp: health.http,
          statusHttp: current.http,
          status: current.json.data?.status ?? null,
          loginState: current.json.data?.login?.state ?? null,
        };
        if (health.http !== 200)
          report.localFailures.push({ phase: "health", http: health.http });
        if (current.json.data?.login?.errorCode)
          report.externalFailures.push({
            phase: "verify",
            code: current.json.data.login.errorCode,
            message: current.json.data.login.error,
          });
        await persist();
        if (current.json.data?.login?.state !== "WAITING") break;
        if (Date.now() - started > 330000)
          throw new Error("Verification exceeded its bound");
        await new Promise((r) => setTimeout(r, 5000));
      } while (Date.now() - started <= 330000);
    }
  }
} catch (error) {
  report.localFailures.push({ phase: "acceptance", ...walletError(error) });
  process.exitCode = 1;
} finally {
  await app?.close();
  report.finishedAt = new Date().toISOString();
  await persist();
  console.log(
    JSON.stringify({
      output: "logs/server-baw-scan-connect-live.json",
      pairing: report.pairing,
      polling: report.polling,
      localFailures: report.localFailures.length,
      externalFailures: report.externalFailures.length,
    }),
  );
}
