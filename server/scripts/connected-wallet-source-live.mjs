// Read-only real CLI/API acceptance plus explicitly labelled isolated RPC/CLI fixtures.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const require = createRequire(import.meta.url);
require("reflect-metadata");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
process.chdir(resolve(root, "server"));
const { Test } = require("@nestjs/testing");
const { WalletModule } = require("../dist/modules/wallet/wallet.module.js");
const { BawService } = require("../dist/modules/wallet/baw.service.js");
const { WalletService } = require("../dist/modules/wallet/wallet.service.js");
const { NetworkService } = require("../dist/common/network.service.js");
const { PrismaService } = require("../dist/prisma/prisma.service.js");
const { setupApp } = require("../dist/common/setup-app.js");
const { readLedger } = require("../dist/modules/wallet/wallet-delegation.js");
const output = resolve(root, "logs/server-connected-wallet-source-live.json");
const report = {
  startedAt: new Date().toISOString(),
  mode: "read-only-real-baw-and-isolated-loopback-fixtures",
  real: [],
  fixtures: [],
  fixtureLayer: "WalletService.status + chain RPC fixtures; not live funds",
  resolvedLocalIssues: [
    "Shared TS source imports caused rootDir errors; moved shared declarations to wallet.d.ts and removed emitted JS.",
    "Build overlapped existing watcher and briefly interrupted 9010; source watcher recovered automatically; no manual restart.",
    "Initial live fixture incorrectly supplied AUTHORIZING as a raw CLI status; corrected to WalletService.status fixture.",
  ],
  localFailures: [],
  externalFailures: [],
  tradeSubmitted: false,
  signinOrSignoutCalled: false,
};
const db = new PrismaService();
const apps = [];
const digest = (value) => createHash("sha256").update(value).digest("hex");
const envSnapshot = async () => {
  const values = {};
  for (const path of [".env", "server/.env", "mobile/.env", "web/.env"])
    try {
      values[path] = digest(await readFile(resolve(root, path)));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  return JSON.stringify(values);
};
const protectedSnapshot = async () => ({
  cooker: await db.watchedWallet.findMany({
    where: { label: { contains: "Cooker", mode: "insensitive" } },
    select: { id: true, chain: true, addressNormalized: true, label: true },
    orderBy: { id: "asc" },
  }),
  sessions: await db.executorSession.findMany({
    where: { id: { in: ["w1", "w2", "w3"] } },
    select: { id: true, walletScope: true, role: true, label: true },
    orderBy: { id: "asc" },
  }),
});
const createApp = async (overrides = []) => {
  let builder = Test.createTestingModule({ imports: [WalletModule] });
  for (const [token, value] of overrides)
    builder = builder.overrideProvider(token).useValue(value);
  const module = await builder.compile();
  const app = module.createNestApplication({ logger: false });
  apps.push(app);
  setupApp(app);
  await app.listen(0, "127.0.0.1");
  return await app.getUrl();
};
const get = async (base, path) => {
  const response = await fetch(base + "/api/v1/wallet/" + path, {
    signal: AbortSignal.timeout(45000),
  });
  return {
    http: response.status,
    body: await response.json(),
    cache: response.headers.get("cache-control"),
  };
};
const realCheck = async (base, ledgerScope) => {
  const status = await get(base, "status");
  report.real.push({
    endpoint: "status",
    http: status.http,
    status: status.body.data?.status ?? null,
    addressCount: status.body.data?.addresses?.length ?? 0,
  });
  if (status.body.code !== 0) {
    report.externalFailures.push({
      endpoint: "status",
      code: status.body.code,
    });
    return;
  }
  for (const chain of ["bsc", "solana"]) {
    for (const endpoint of ["identity", "holdings"]) {
      const result = await get(base, endpoint + "?chain=" + chain);
      const value = result.body.data;
      const row = {
        endpoint,
        chain,
        http: result.http,
        code: result.body.code,
        returnedAddress: Boolean(value?.address),
        returnedScope: Boolean(value?.scope),
        returnedLedgerScope: Boolean(
          value?.scope && ledgerScope === value.scope,
        ),
        source: value?.addressSource ?? null,
        coverage: value?.coverage ?? null,
        addressMatchesStatus: value?.address
          ? status.body.data.addresses?.some(
              (a) =>
                a.binanceChainId === (chain === "bsc" ? "56" : "CT_501") &&
                (chain === "bsc" ? a.address.toLowerCase() : a.address) ===
                  (chain === "bsc"
                    ? value.address.toLowerCase()
                    : value.address),
            )
          : null,
      };
      report.real.push(row);
      if (status.body.data.status !== "CONNECTED") {
        assert.equal(result.http, 409);
        assert.equal(result.body.code, "WALLET_NOT_CONNECTED");
        assert.equal(value, null);
        assert.equal(row.returnedLedgerScope, false);
      } else if (result.body.code === 0) {
        assert.equal(value.addressSource, "WALLET_STATUS_ADDRESSES");
        assert.equal(row.addressMatchesStatus, true);
      } else if (result.body.code !== "WALLET_ADDRESS_MISSING") {
        report.externalFailures.push({
          endpoint,
          chain,
          code: result.body.code,
        });
      }
    }
  }
};
try {
  const envBefore = await envSnapshot();
  const before = await protectedSnapshot();
  report.protectedBefore = {
    cookerCount: before.cooker.length,
    sessionIds: before.sessions.map((s) => s.id),
  };
  assert.ok(before.cooker.length > 0, "Expected existing Cooker observation");
  assert.deepEqual(
    before.sessions.map((s) => s.id),
    ["w1", "w2", "w3"],
  );
  let ledgerScope = null;
  try {
    ledgerScope = readLedger().scope;
  } catch {
    /* Comparison only; never an API source. */
  }
  const realBase = await createApp();
  await realCheck(realBase, ledgerScope);

  const evm = "0x" + "ab".repeat(20);
  const sol = "So11111111111111111111111111111111111111112";
  let state = "CONNECTED";
  const calls = [];
  const network = {
    json: async (_url, body) => {
      calls.push({ method: body.method, params: body.params });
      const result = {
        eth_chainId: "0x38",
        eth_blockNumber: "0x123",
        eth_getBalance: "0xde0b6b3a7640001",
        getGenesisHash: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
        getBalance: { value: 1234567891 },
      };
      assert.ok(body.method in result, "Unexpected fixture RPC call");
      return { result: result[body.method] };
    },
  };
  const fixtureBase = await createApp([
    [
      WalletService,
      {
        status: async () => ({
          status: state,
          login: null,
          addresses:
            state === "CONNECTED"
              ? [
                  { binanceChainId: "56", chainName: "BSC", address: evm },
                  {
                    binanceChainId: "CT_501",
                    chainName: "Solana",
                    address: sol,
                  },
                ]
              : undefined,
        }),
      },
    ],
    [
      PrismaService,
      {
        executorSession: {
          findFirst: () => {
            throw new Error("Current identity must not query sessions");
          },
        },
      },
    ],
    [
      BawService,
      {
        run: async () => {
          throw new Error("Fixtures must not call CLI");
        },
      },
    ],
    [NetworkService, network],
  ]);
  for (const chain of ["bsc", "solana"]) {
    const identity = await get(fixtureBase, "identity?chain=" + chain);
    const holdings = await get(fixtureBase, "holdings?chain=" + chain);
    const expected = chain === "bsc" ? evm : sol;
    assert.equal(identity.http, 200);
    assert.equal(identity.body.data.address, expected);
    assert.equal(holdings.http, 200);
    assert.equal(holdings.body.data.address, expected);
    assert.equal(holdings.body.data.coverage, "NATIVE_ONLY");
    assert.equal(holdings.body.data.assets.length, 1);
    assert.equal(
      holdings.body.data.assets[0].balance,
      chain === "bsc" ? "1.000000000000000001" : "1.234567891",
    );
    assert.equal(holdings.body.data.assets[0].valueUsd, null);
    assert.ok(
      calls.some(
        (c) =>
          c.method === (chain === "bsc" ? "eth_getBalance" : "getBalance") &&
          c.params[0] === expected,
      ),
    );
    report.fixtures.push({
      chain,
      simulatedState: state,
      identityHttp: identity.http,
      holdingsHttp: holdings.http,
      addressMatchesStatus: true,
      rpcUsesSelectedAddress: true,
      ledgerUsed: false,
      coverage: holdings.body.data.coverage,
      source: holdings.body.data.addressSource,
      explicitFixtureNotLiveFunds: true,
    });
  }
  for (const next of ["AUTHORIZING", "UNCONNECTED", "CREATING"]) {
    state = next;
    for (const endpoint of ["identity", "holdings"]) {
      const result = await get(fixtureBase, endpoint);
      assert.equal(result.http, 409);
      assert.equal(result.body.code, "WALLET_NOT_CONNECTED");
      assert.equal(result.body.data, null);
      report.fixtures.push({
        simulatedState: state,
        endpoint,
        http: result.http,
        code: result.body.code,
        returnedLedgerScope: false,
      });
    }
  }
  const after = await protectedSnapshot();
  report.protectedAfter = {
    cookerCount: after.cooker.length,
    sessionIds: after.sessions.map((s) => s.id),
    recordsPreserved: JSON.stringify(before) === JSON.stringify(after),
  };
  assert.deepEqual(after, before);
  report.envUnchangedDuringAcceptance = (await envSnapshot()) === envBefore;
  assert.equal(report.envUnchangedDuringAcceptance, true);
  report.existingServices = {};
  for (const port of [8081, 9010]) {
    try {
      const r = await fetch(
        `http://127.0.0.1:${port}/${port === 9010 ? "api/v1/health" : ""}`,
        { signal: AbortSignal.timeout(10000) },
      );
      report.existingServices[port] = { http: r.status };
    } catch {
      report.existingServices[port] = { reachable: false };
    }
  }
} catch (error) {
  report.localFailures.push({
    code: error.code ?? "ACCEPTANCE_FAILED",
    message:
      "Acceptance assertion or local read failed; no raw upstream output recorded",
  });
  process.exitCode = 1;
} finally {
  for (const app of apps.reverse()) await app.close();
  await db.$disconnect();
  report.completedAt = new Date().toISOString();
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + "\n");
  console.log(
    JSON.stringify({
      localFailures: report.localFailures.length,
      externalFailures: report.externalFailures.length,
      realChecks: report.real.length,
      fixtureChecks: report.fixtures.length,
    }),
  );
}
