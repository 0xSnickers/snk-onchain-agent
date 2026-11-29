import { Controller, Get, Header, Post, Query } from "@nestjs/common";
import {
  ConnectedHoldingsQuery,
  ConnectedIdentityQuery,
} from "./connected-wallet.dto";
import { HoldingsService } from "./holdings.service";
import { WalletIdentityService } from "./wallet-identity.service";
import { WalletService } from "./wallet.service";
@Controller("wallet")
export class WalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly identity: WalletIdentityService,
    private readonly holdings: HoldingsService,
  ) {}
  @Get("identity") @Header("Cache-Control", "no-store") identityView(
    @Query() q: ConnectedIdentityQuery,
  ) {
    return this.identity.connected(q.chain, q.walletScope);
  }
  @Get("holdings") @Header("Cache-Control", "no-store") holdingsView(
    @Query() q: ConnectedHoldingsQuery,
  ) {
    return this.holdings.current(false, q.chain);
  }
  @Get("status") @Header("Cache-Control", "no-store") status() {
    return this.wallet.status();
  }
  @Get("overview") overview() {
    return this.wallet.overview();
  }
  @Post("signin") @Header("Cache-Control", "no-store") signin() {
    return this.wallet.signin();
  }
  @Post("signout") @Header("Cache-Control", "no-store") signout() {
    return this.wallet.signout();
  }
}
