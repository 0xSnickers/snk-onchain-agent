import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { tokenAddress } from "../market/token-address";
import { WalletService } from "./wallet.service";
import type { WalletIdentity } from "../../../../packages/contracts/src/wallet";

export type ConnectedChain = "bsc" | "solana";

@Injectable()
export class ConnectedWalletService {
  constructor(private readonly wallet: WalletService) {}

  get connectionVersion() {
    return this.wallet.connectionVersion;
  }

  async current(chain: ConnectedChain = "bsc"): Promise<WalletIdentity> {
    const status = await this.wallet.status();
    if (status.status !== "CONNECTED")
      throw new AppError(
        "WALLET_NOT_CONNECTED",
        "Connect your wallet and complete verification first",
        409,
      );
    const chainId = chain === "bsc" ? "56" : "CT_501";
    const addresses = status.addresses ?? [];
    const candidates = addresses.filter((a) => a.binanceChainId === chainId);
    let address: string;
    try {
      if (candidates.length !== 1) throw new Error();
      address = tokenAddress(chain, candidates[0].address);
      if (chain === "bsc" && /^0x0{40}$/.test(address)) throw new Error();
    } catch {
      throw new AppError(
        "WALLET_ADDRESS_MISSING",
        "Wallet must return one valid address for the requested chain",
        409,
      );
    }
    return {
      scope: `${chain === "bsc" ? "EVM" : "SOLANA"}:${address}`,
      address,
      addresses,
      addressSource: "WALLET_STATUS_ADDRESSES",
    };
  }
}
