import { IsIn, IsOptional, Matches } from "class-validator";
import type { ConnectedChain } from "./connected-wallet.service";
import { WORKBENCH_WALLET_SCOPE } from "./wallet-scope";

export class ConnectedHoldingsQuery {
  @IsOptional() @IsIn(["bsc", "solana"]) chain?: ConnectedChain;
}

export class ConnectedIdentityQuery extends ConnectedHoldingsQuery {
  @IsOptional()
  @Matches(WORKBENCH_WALLET_SCOPE)
  walletScope?: string;
}
