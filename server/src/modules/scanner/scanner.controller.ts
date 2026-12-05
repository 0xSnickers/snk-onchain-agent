import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import {
  ScannerBoardQueryDto,
  ScannerShadowReportQueryDto,
  ScannerSignalParamDto,
  ScannerTriggerBodyDto,
} from "./scanner.dto";
import { ScannerReportService } from "./scanner-report.service";
import { ScannerService } from "./scanner.service";

@Controller("scanner")
export class ScannerController {
  constructor(
    private readonly scanner: ScannerService,
    private readonly reports: ScannerReportService,
  ) {}

  @Get("board")
  board(@Query() query: ScannerBoardQueryDto) {
    return this.scanner.getBoard(
      query.chain ?? "bsc",
      query.state,
      query.stage,
    );
  }

  @Post("scan")
  scan(@Body() body: ScannerTriggerBodyDto) {
    return this.scanner.triggerScan(body.chain ?? "bsc", "MANUAL");
  }

  @Get("signals/:id")
  detail(@Param() params: ScannerSignalParamDto) {
    return this.scanner.getSignalDetail(params.id);
  }

  @Post("alerts/:id/read")
  markAlertRead(@Param() params: ScannerSignalParamDto) {
    return this.scanner.markAlertRead(params.id);
  }

  @Post("alerts/read-all")
  markAllAlertsRead(@Body() body: ScannerTriggerBodyDto) {
    return this.scanner.markAllAlertsRead(body.chain ?? "bsc");
  }

  @Get("shadow-report")
  shadowReport(@Query() query: ScannerShadowReportQueryDto) {
    return this.reports.getShadowReport(query.chain ?? "bsc", query.days ?? 7);
  }
}
