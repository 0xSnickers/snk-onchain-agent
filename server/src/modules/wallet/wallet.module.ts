import { HoldingsImagesProvider } from "./holdings-images.provider";
import { HoldingsMetadataProvider } from "./holdings-metadata.provider";
import { PrismaService } from "../../prisma/prisma.service";
import { WalletIdentityService } from "./wallet-identity.service";
import { Module } from "@nestjs/common";
import { NetworkService } from "../../common/network.service";
import { BawService } from "./baw.service";
import { HoldingsService } from "./holdings.service";
import { WalletService } from "./wallet.service";
import { WalletController } from "./wallet.controller";
import { ConnectedWalletService } from "./connected-wallet.service";
import { ConnectedHoldingsProvider } from "./connected-holdings.provider";
import { ChainlinkPriceProvider } from "./chainlink-price.provider";
import { MarketRpcProvider } from "../market/market-rpc.provider";
@Module({
  controllers: [WalletController],
  providers: [
    PrismaService,
    BawService,
    WalletService,
    ConnectedWalletService,
    ConnectedHoldingsProvider,
    ChainlinkPriceProvider,
    MarketRpcProvider,
    WalletIdentityService,
    HoldingsService,
    HoldingsImagesProvider,
    HoldingsMetadataProvider,
    NetworkService,
  ],
  exports: [
    BawService,
    WalletService,
    ConnectedWalletService,
    WalletIdentityService,
    HoldingsService,
    ChainlinkPriceProvider,
  ],
})
export class WalletModule {}
