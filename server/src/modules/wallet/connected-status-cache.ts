import { AppError } from "../../common/http";
import type { WalletStatus } from "../../../../packages/contracts/src/wallet";

// Cache only the public status projection, never raw CLI responses or credentials.
export class ConnectedStatusCache {
  private cached?: { until: number; value: WalletStatus };
  private pending?: Promise<WalletStatus>;
  private revision = 0;

  get version() {
    return this.revision;
  }

  invalidate() {
    this.revision++;
    this.cached = undefined;
    this.pending = undefined;
  }

  read(
    load: () => Promise<WalletStatus>,
    cacheConnected = true,
  ): Promise<WalletStatus> {
    if (cacheConnected && this.cached && this.cached.until > Date.now())
      return Promise.resolve(this.cached.value);
    if (this.pending) return this.pending;
    const revision = this.revision;
    const pending = load()
      .then((value) => {
        if (revision !== this.revision)
          throw new AppError(
            "WALLET_CHANGED",
            "Wallet authorization changed during status read",
            409,
          );
        if (value.status === "CONNECTED") {
          if (cacheConnected) this.cached = { until: Date.now() + 2000, value };
        } else this.invalidate();
        return value;
      })
      .catch((error: unknown) => {
        // A failed status read cannot authorize holdings, but is not evidence
        // of a new wallet session. Keep the version so last-good balances can
        // be used after identity is successfully confirmed again.
        if (revision === this.revision) this.cached = undefined;
        throw error;
      })
      .finally(() => {
        if (this.pending === pending) this.pending = undefined;
      });
    this.pending = pending;
    return pending;
  }
}
