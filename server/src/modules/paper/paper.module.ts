import { Module } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { MarketModule } from "../market/market.module";
import { ScannerModule } from "../scanner/scanner.module";
import { WatchModule } from "../watch/watch.module";
import { PaperExecutionAdapter } from "./paper-execution.adapter";
import { PaperController } from "./paper.controller";
import { PaperRepository } from "./paper.repository";
import { PaperService } from "./paper.service";

@Module({
  imports: [MarketModule, ScannerModule, WatchModule],
  controllers: [PaperController],
  providers: [
    PrismaService,
    PaperExecutionAdapter,
    PaperRepository,
    PaperService,
  ],
  exports: [PaperService],
})
export class PaperModule {}
