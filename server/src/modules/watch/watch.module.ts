import { Module } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { WatchController } from "./watch.controller";
import { WatchService } from "./watch.service";
import { WatchRepository } from "./watch.repository";

import { NetworkService } from "../../common/network.service";
import { WatchActivityController } from "./watch-activity.controller";
import { WatchActivityService } from "./watch-activity.service";
import { WatchActivityRepository } from "./watch-activity.repository";
import { WatchRadarService } from "./watch-radar.service";
import { WatchCollectionRepository } from "./watch-collection.repository";
import { WatchCollectorService } from "./watch-collector.service";
import { WatchRpcProvider } from "./watch-rpc.provider";
import { WatchEvmAdapter } from "./watch-evm.adapter";
import { WatchSolanaAdapter } from "./watch-solana.adapter";

import { WatchTokenMetadataProvider } from "./watch-token-metadata.provider";
import { WatchHistoricalPriceProvider } from "./watch-historical-price.provider";
import { WatchDayRepository } from "./watch-day.repository";
import { WatchDaySolana } from "./watch-day-solana";
import { WatchDayEvm } from "./watch-day-evm";
import { WatchDayService } from "./watch-day.service";
import { WatchDemandTracker } from "./watch-demand";
import { WatchAddressGuard } from "./watch-address-guard";
import { WatchProfileProvider } from "./watch-profile.provider";
import { WatchRealtimeService } from "./watch-realtime.service";
import { WatchStreamBus } from "./watch-stream.bus";

// The collector is background-only; activity HTTP requests read the persisted cache.
@Module({
  controllers: [WatchController, WatchActivityController],
  providers: [
    PrismaService,
    WatchService,
    WatchRepository,
    NetworkService,
    WatchDemandTracker,
    WatchStreamBus,
    WatchAddressGuard,
    WatchProfileProvider,
    WatchActivityService,
    WatchActivityRepository,
    WatchRadarService,
    WatchCollectionRepository,
    WatchCollectorService,
    WatchRpcProvider,
    WatchEvmAdapter,
    WatchSolanaAdapter,
    WatchTokenMetadataProvider,
    WatchHistoricalPriceProvider,
    WatchDayRepository,
    WatchDaySolana,
    WatchDayEvm,
    WatchDayService,
    WatchRealtimeService,
  ],
  exports: [WatchRadarService],
})
export class WatchModule {}
