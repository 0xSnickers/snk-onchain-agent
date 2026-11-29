import { IsOptional, Matches } from "class-validator";
import { WORKBENCH_WALLET_SCOPE } from "./wallet-scope";
export class WalletScopeQuery {
  @IsOptional() @Matches(WORKBENCH_WALLET_SCOPE) walletScope?: string;
}
