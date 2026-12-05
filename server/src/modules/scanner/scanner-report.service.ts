import { Injectable } from "@nestjs/common";
import type {
  ScannerChain,
  ScannerShadowReportResponse,
} from "../../../../packages/contracts/src/scanner";
import { PrismaService } from "../../prisma/prisma.service";
import { mapScannerSignalRow } from "./scanner-mapper";
import { buildScannerShadowReport } from "./scanner-shadow-report";

@Injectable()
export class ScannerReportService {
  constructor(private readonly prisma: PrismaService) {}

  async getShadowReport(
    chain: ScannerChain,
    windowDays = 7,
  ): Promise<ScannerShadowReportResponse> {
    const safeDays = Math.min(30, Math.max(1, Math.floor(windowDays || 7)));
    const now = new Date();
    const since = new Date(now.getTime() - safeDays * 86_400_000);

    const [signalRows, runRows] = await Promise.all([
      this.prisma.scannerSignal.findMany({
        where: { chain, lastEvaluatedAt: { gte: since } },
        orderBy: { lastEvaluatedAt: "desc" },
        take: 500,
      }),
      this.prisma.scannerScanRun.findMany({
        where: { chain, startedAt: { gte: since } },
        orderBy: { startedAt: "desc" },
        take: 1000,
      }),
    ]);

    return buildScannerShadowReport(
      chain,
      signalRows.map(mapScannerSignalRow),
      runRows,
      safeDays,
      now,
    );
  }
}
