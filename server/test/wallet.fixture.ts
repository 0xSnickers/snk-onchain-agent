import { WalletService } from "../src/modules/wallet/wallet.service";
import { BawService } from "../src/modules/wallet/baw.service";
export function walletFixture() {
  let connected = false;
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const verification = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const address = "0x" + "12".repeat(20);
  const login = {
    urlForWeb: "https://web3.binance.com/en/agent-login?url=fixture",
    qrCodeId: "fixture-qr",
    pairingCode: "654321",
    expireAt: String(Date.now() + 300000),
  };
  const run = jest.fn(
    async (command: string, _input?: unknown, signal?: AbortSignal) => {
      if (command === "status")
        return {
          status: connected ? "CONNECTED" : "UNCONNECTED",
          sessionToken: "secret",
        };
      if (command === "address")
        return {
          addresses: [
            {
              binanceChainId: "56",
              chainName: "BSC",
              address,
              clientId: "secret",
            },
          ],
          sessionToken: "secret",
        };
      if (command === "signin")
        return { ...login, sessionToken: "secret", clientId: "secret" };
      if (command === "verify") {
        return Promise.race([
          verification,
          new Promise((_r, no) =>
            signal?.addEventListener("abort", () => no(new Error("aborted")), {
              once: true,
            }),
          ),
        ]);
      }
      if (command === "signout") {
        connected = false;
        return { status: "LOGGED_OUT", token: "secret" };
      }
      throw new Error("Unexpected fixture command");
    },
  );
  const service = new WalletService({ run } as unknown as BawService);
  return {
    service,
    run,
    login,
    address,
    resolve,
    reject,
    connect: () => {
      connected = true;
    },
  };
}
