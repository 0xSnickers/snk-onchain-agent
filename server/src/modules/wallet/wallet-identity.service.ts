import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { AppError } from "../../common/http";
import { readLedgerIdentity } from "./wallet-delegation";
import {
  ConnectedWalletService,
  ConnectedChain,
} from "./connected-wallet.service";
import { registeredScopeIdentity, walletScopeChain } from "./wallet-scope";

export { bscScope } from "./wallet-delegation";

@Injectable()
export class WalletIdentityService {
  constructor(
    private readonly db: PrismaService,
    private readonly connectedWallet: ConnectedWalletService,
  ) {}
  async connected(chain: ConnectedChain = "bsc", scope?: string) {
    const identity = await this.connectedWallet.current(chain);
    if (scope && scope !== identity.scope)
      throw new AppError(
        "WALLET_CHANGED",
        "Requested scope is not the connected wallet",
        409,
      );
    return identity;
  }
  // An omitted scope deliberately keeps the historical Mint ledger partition.
  async current(scope?: string) {
    if (!scope) return readLedgerIdentity();
    let connectionError: unknown;
    try {
      const identity = await this.connectedWallet.current(
        walletScopeChain(scope),
      );
      if (identity.scope === scope) return identity;
    } catch (error) {
      connectionError = error;
    }
    // Registered historical partitions remain readable independently of CLI status.
    const known =
      (await this.db.executorSession.findFirst({
        where: { walletScope: scope },
      })) ||
      (await this.db.walletActivity.findFirst({
        where: { walletScope: scope },
        select: { id: true },
      }));
    if (!known) {
      if (
        connectionError &&
        !(
          connectionError instanceof AppError &&
          ["WALLET_NOT_CONNECTED", "WALLET_ADDRESS_MISSING"].includes(
            connectionError.code,
          )
        )
      )
        throw connectionError;
      throw new AppError(
        "WALLET_SCOPE_UNKNOWN",
        "Wallet scope has not been registered or imported",
        404,
      );
    }
    return registeredScopeIdentity(scope);
  }
}
