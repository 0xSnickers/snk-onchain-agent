import { Module } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MarketModule } from "../market/market.module";
import { ScannerAlertsRepository } from "./scanner-alerts.repository";
import { ScannerController } from "./scanner.controller";
import { ScannerFeedProvider } from "./scanner-feed.provider";
import { ScannerReportService } from "./scanner-report.service";
import { ScannerRepository } from "./scanner.repository";
import { ScannerService } from "./scanner.service";

@Module({
  imports: [MarketModule],
  controllers: [ScannerController],
  providers: [
    PrismaService,
    ScannerFeedProvider,
    ScannerRepository,
    ScannerAlertsRepository,
    ScannerReportService,
    ScannerService,
  ],
  exports: [ScannerService, ScannerRepository],
})
export class ScannerModule {}
