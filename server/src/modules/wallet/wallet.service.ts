import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { AppError } from "../../common/http";
import { object } from "../../common/safe-data";
import { refuseLiveWallet } from "./wallet-delegation";
import { BawService } from "./baw.service";
import { evmAddress } from "./command-args";
import { walletError } from "./baw-error";
import { loginProjection } from "./wallet-login";
import { ConnectedStatusCache } from "./connected-status-cache";
import type {
  Login,
  WalletStatus,
  WalletAddress,
} from "../../../../packages/contracts/src/wallet";

@Injectable()
export class WalletService implements OnModuleDestroy {
  constructor(private readonly baw: BawService) {}
  private login: Login | null = null;
  private starting = false;
  private signingOut = false;
  private verifier?: AbortController;
  private verification?: Promise<void>;
  private epoch = 0;
  private executing = false;
  private readonly statusCache = new ConnectedStatusCache();

  get connectionVersion() {
    return this.statusCache.version;
  }

  async onModuleDestroy() {
    this.verifier?.abort();
    await this.verification;
  }
  private expire() {
    if (
      this.login?.state === "WAITING" &&
      Number(this.login.expireAt) <= Date.now()
    ) {
      this.epoch++;
      this.verifier?.abort();
      this.verifier = undefined;
      this.login = { ...this.login, state: "EXPIRED" };
      this.statusCache.invalidate();
    }
  }
  async status(): Promise<WalletStatus> {
    this.expire();
    return this.statusCache.read(() => this.readStatus(), !this.executing);
  }
  private async readStatus(): Promise<WalletStatus> {
    try {
      const d = object(await this.baw.run("status"));
      if (!["CONNECTED", "UNCONNECTED", "CREATING"].includes(String(d.status)))
        throw new AppError(
          "WALLET_UNAVAILABLE",
          "Wallet returned an invalid connection status",
        );
      if (this.starting || this.signingOut || this.login?.state === "WAITING")
        return { status: "AUTHORIZING", login: this.login };
      const addresses =
        d.status === "CONNECTED" ? await this.addresses() : undefined;
      return {
        status: d.status as string,
        login: this.login,
        ...(addresses ? { addresses } : {}),
      };
    } catch (error) {
      if (this.login?.state === "WAITING")
        return {
          status: "AUTHORIZING",
          login: this.login,
          statusError: walletError(error),
        };
      throw error;
    }
  }
  async addresses(): Promise<WalletAddress[]> {
    const d = object(await this.baw.run("address"));
    if (!Array.isArray(d.addresses))
      throw new AppError(
        "WALLET_ADDRESS_MISSING",
        "Wallet did not return addresses",
        409,
      );
    return d.addresses
      .map(object)
      .filter(
        (a) =>
          typeof a.binanceChainId === "string" &&
          typeof a.chainName === "string" &&
          typeof a.address === "string" &&
          (a.binanceChainId === "CT_501"
            ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a.address)
            : evmAddress(a.address)),
      )
      .map((a) => ({
        binanceChainId: a.binanceChainId as string,
        chainName: (a.chainName as string).slice(0, 80),
        address: a.address as string,
      }));
  }
  async connected(chainId = "56") {
    const s = await this.status();
    if (s.status !== "CONNECTED")
      throw new AppError(
        "WALLET_NOT_CONNECTED",
        "Connect your wallet and complete verification first",
        409,
      );
    const a = s.addresses?.find((a) => a.binanceChainId === chainId);
    if (!a)
      throw new AppError(
        "WALLET_ADDRESS_MISSING",
        "Wallet has no address for the requested chain",
        409,
      );
    return a.address;
  }
  async withExecution<T>(fn: () => Promise<T>) {
    this.expire();
    if (
      this.executing ||
      this.starting ||
      this.signingOut ||
      this.login?.state === "WAITING"
    )
      throw new AppError(
        "WALLET_BUSY",
        "Wallet authorization or execution is in progress",
        409,
      );
    this.executing = true;
    // Execution keeps its existing fresh pre-consumption wallet checks.
    this.statusCache.invalidate();
    try {
      return await fn();
    } finally {
      this.executing = false;
      this.statusCache.invalidate();
    }
  }
  overview(): never {
    refuseLiveWallet();
  }
  async signin(): Promise<WalletStatus> {
    this.expire();
    if (this.starting || this.signingOut || this.executing)
      throw new AppError(
        "LOGIN_IN_PROGRESS",
        "Wallet operation is in progress",
        409,
      );
    if (this.login?.state === "WAITING")
      return { status: "AUTHORIZING", login: this.login };
    this.starting = true;
    this.statusCache.invalidate();
    try {
      await this.verification;
      const raw = object(await this.baw.run("signin"));
      this.statusCache.invalidate();
      if (raw.status === "ALREADY_CONNECTED") {
        this.login = null;
        this.starting = false;
        return await this.status();
      }
      const login = loginProjection(raw);
      if (login.qrCodeId === this.login?.qrCodeId)
        throw new AppError(
          "INVALID_PAIRING",
          "Wallet returned a previously used pairing ID; request a new code",
          409,
        );
      const epoch = ++this.epoch;
      const controller = new AbortController();
      this.login = login;
      this.verifier = controller;
      // execFile is asynchronous; retain the child until verification completes.
      this.verification = this.verify(login.qrCodeId, epoch, controller);
      return { status: "AUTHORIZING", login };
    } finally {
      this.starting = false;
      this.statusCache.invalidate();
    }
  }
  private async verify(id: string, epoch: number, controller: AbortController) {
    try {
      const result = object(
        await this.baw.run("verify", id, controller.signal),
      );
      if (this.epoch !== epoch) return;
      if (result.status !== "SUCCESS")
        throw new AppError(
          "AUTH_VERIFY_FAILED",
          "Wallet verification did not return SUCCESS",
          409,
        );
      this.login = { ...this.login!, state: "VERIFIED" };
      // Subsequent real wallet status/address reads determine CONNECTED.
    } catch (error) {
      if (this.epoch === epoch) {
        const failure = walletError(error);
        this.login = {
          ...this.login!,
          state: "FAILED",
          error: failure.message,
          errorCode: failure.code,
        };
      }
    } finally {
      if (this.epoch === epoch) {
        this.verifier = undefined;
        this.statusCache.invalidate();
      }
    }
  }
  async signout(): Promise<WalletStatus> {
    if (this.starting || this.signingOut || this.executing)
      throw new AppError("WALLET_BUSY", "Wallet operation is in progress", 409);
    this.signingOut = true;
    this.statusCache.invalidate();
    this.epoch++;
    this.verifier?.abort();
    this.verifier = undefined;
    this.login = null;
    try {
      await this.verification;
      const d = object(await this.baw.run("signout"));
      this.statusCache.invalidate();
      if (d.status !== "LOGGED_OUT")
        throw new AppError(
          "AUTH_SIGNOUT_FAILED",
          "Wallet signout did not return LOGGED_OUT",
        );
      this.signingOut = false;
      return await this.status();
    } finally {
      this.signingOut = false;
      this.statusCache.invalidate();
    }
  }
}
