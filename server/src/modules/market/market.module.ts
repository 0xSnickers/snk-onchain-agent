import { Module } from "@nestjs/common";
import { NetworkService } from "../../common/network.service";
import { MarketController } from "./market.controller";
import { MarketService } from "./market.service";
import { MarketKlineMarksService } from "./market-kline-marks.service";
import { DexscreenerProvider } from "./dexscreener.provider";
import { GeckoTerminalProvider } from "./geckoterminal.provider";
import { GmgnProvider } from "./gmgn.provider";
import { AgentLaunchService } from "./agent-launch.service";
import { LaunchHttpProvider } from "./launch-http.provider";
import { FlapAgentProvider } from "./flap-agent.provider";
import { MarketRpcProvider } from "./market-rpc.provider";
import { TokenRpcProvider } from "./token-rpc.provider";
import { MarketTokenService } from "./market-token.service";
import { MarketNativePricesService } from "./market-native-prices.service";
import { PancakeQuoteProvider } from "./pancake-quote.provider";
import { MarketQuoteService } from "./market-quote.service";
import { LifiQuoteProvider } from "./lifi-quote.provider";
import { JupiterQuoteProvider } from "./jupiter-quote.provider";
import { MarketUnsignedRouteProvider } from "./market-unsigned-route.provider";
import { MarketSwapService } from "./market-swap.service";
import { WalletModule } from "../wallet/wallet.module";
import { MarketOrderService } from "./market-order.service";
import { PrismaService } from "../../prisma/prisma.service";
@Module({
  imports: [WalletModule],
  exports: [AgentLaunchService, LaunchHttpProvider, GmgnProvider, DexscreenerProvider],
  controllers: [MarketController],
  providers: [
    MarketRpcProvider,
    TokenRpcProvider,
    MarketTokenService,
    MarketNativePricesService,
    PancakeQuoteProvider,
    MarketQuoteService,
    JupiterQuoteProvider,
    LifiQuoteProvider,
    MarketUnsignedRouteProvider,
    MarketSwapService,
    MarketOrderService,
    PrismaService,
    AgentLaunchService,
    LaunchHttpProvider,
    FlapAgentProvider,
    MarketService,
    MarketKlineMarksService,
    DexscreenerProvider,
    GeckoTerminalProvider,
    GmgnProvider,
    NetworkService,
  ],
})
export class MarketModule {}
