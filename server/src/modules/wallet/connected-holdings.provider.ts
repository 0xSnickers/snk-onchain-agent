import { Injectable } from "@nestjs/common";
import { formatUnits } from "ethers";
import { AppError } from "../../common/http";
import { MarketRpcProvider } from "../market/market-rpc.provider";
import type { ConnectedChain } from "./connected-wallet.service";
import type { HoldingAsset } from "../../../../packages/contracts/src/wallet";

@Injectable()
export class ConnectedHoldingsProvider {
  constructor(private readonly rpc: MarketRpcProvider) {}

  bscBlock() {
    return this.rpc.bscBlock();
  }

  async native(
    chain: ConnectedChain,
    address: string,
    checkedBlock?: string,
  ): Promise<HoldingAsset> {
    let raw: bigint;
    const decimals = chain === "bsc" ? 18 : 9;
    const symbol = chain === "bsc" ? "BNB" : "SOL";
    if (chain === "bsc") {
      const block = checkedBlock ?? (await this.bscBlock());
      const value = await this.rpc.read<unknown>("bsc", "eth_getBalance", [
        address,
        block,
      ]);
      if (typeof value !== "string" || !/^0x[0-9a-f]{1,64}$/i.test(value))
        throw this.invalidBalance();
      raw = BigInt(value);
    } else {
      await this.rpc.solanaMainnet();
      const result = await this.rpc.read<{ value?: unknown }>(
        "solana",
        "getBalance",
        [address, { commitment: "finalized" }],
      );
      // JSON numbers above MAX_SAFE_INTEGER cannot represent exact lamports.
      if (!Number.isSafeInteger(result?.value) || Number(result.value) < 0)
        throw this.invalidBalance();
      raw = BigInt(result.value as number);
    }
    return {
      kind: "NATIVE",
      symbol,
      name: symbol,
      contractAddress: null,
      balance: formatUnits(raw, decimals),
      decimals,
      valueUsd: null,
      holders: null,
      holdersConfidence: null,
      imageUrl: null,
    };
  }

  private invalidBalance() {
    return new AppError(
      "ASSETS_UNAVAILABLE",
      "Balance RPC returned an invalid or imprecise native balance",
      502,
    );
  }
}
