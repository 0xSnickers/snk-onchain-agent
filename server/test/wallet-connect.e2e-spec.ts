import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { setupApp } from "../src/common/setup-app";
import { BawService } from "../src/modules/wallet/baw.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { walletFixture } from "./wallet.fixture";

describe("scan authorization HTTP flow while verification is pending", () => {
  let app: INestApplication;
  const f = walletFixture();
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(BawService)
      .useValue({ run: f.run })
      .overrideProvider(PrismaService)
      .useValue({ $queryRaw: jest.fn().mockResolvedValue([1]) })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });
  const api = () => request(app.getHttpServer());
  it("returns a QR pairing, serves health/status, verifies using real CLI status and signs out", async () => {
    const signin = await api()
      .post("/api/v1/wallet/signin")
      .send({})
      .expect(201);
    expect(signin.headers["cache-control"]).toBe("no-store");
    expect(signin.body).toMatchObject({
      code: 0,
      data: {
        status: "AUTHORIZING",
        login: {
          qrCodeId: f.login.qrCodeId,
          pairingCode: f.login.pairingCode,
          state: "WAITING",
        },
      },
    });
    expect(JSON.stringify(signin.body)).not.toContain("secret");
    for (let i = 0; i < 3; i++) {
      const [health, status] = await Promise.all([
        api().get("/api/v1/health").expect(200),
        api().get("/api/v1/wallet/status").expect(200),
      ]);
      expect(health.body.data.database).toBe("connected");
      expect(status.body.data.status).toBe("AUTHORIZING");
    }
    expect(
      (
        await api()
          .post("/api/v1/market/swap")
          .send({
            chain: "bsc",
            tokenAddress: f.address,
            amount: "0.001",
            payAsset: "BNB",
            confirmationText: "确认兑换 0.001 BNB",
          })
          .expect(409)
      ).body.code,
    ).toBe("EXECUTION_DISABLED");
    f.connect();
    f.resolve({ status: "SUCCESS", sessionToken: "secret" });
    await new Promise(setImmediate);
    const status = await api().get("/api/v1/wallet/status").expect(200);
    expect(status.body.data).toMatchObject({
      status: "CONNECTED",
      addresses: [{ address: f.address }],
    });
    expect(JSON.stringify(status.body)).not.toContain("secret");
    expect(
      (await api().post("/api/v1/wallet/signout").send({}).expect(201)).body
        .data,
    ).toEqual({ status: "UNCONNECTED", login: null });
  });
});
