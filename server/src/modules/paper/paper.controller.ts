import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import {
  PaperAnalyticsQueryDto,
  PaperChainQueryDto,
  PaperConfigPatchDto,
  PaperPositionParamDto,
  PaperResetBodyDto,
} from "./paper.dto";
import { PaperService } from "./paper.service";

@Controller("paper")
export class PaperController {
  constructor(private readonly paper: PaperService) {}

  @Get("dashboard")
  dashboard(@Query() query: PaperChainQueryDto) {
    return this.paper.getDashboard(query.chain ?? "bsc");
  }

  @Get("analytics")
  analytics(@Query() query: PaperAnalyticsQueryDto) {
    return this.paper.getAnalytics(query.chain ?? "bsc", query.days ?? 7);
  }

  @Patch("config")
  updateConfig(@Body() body: PaperConfigPatchDto) {
    return this.paper.updateConfig(body);
  }

  @Post("evaluate")
  evaluate(@Body() body: PaperChainQueryDto) {
    return this.paper.evaluateChain(body.chain ?? "bsc");
  }

  @Get("positions/:id/timeline")
  positionTimeline(@Param() params: PaperPositionParamDto) {
    return this.paper.getPositionTimeline(params.id);
  }

  @Post("positions/:id/close")
  closePosition(@Param() params: PaperPositionParamDto) {
    return this.paper.closePositionManually(params.id);
  }

  @Post("reset")
  reset(@Body() body: PaperResetBodyDto) {
    return this.paper.resetPortfolio(
      body.chain ?? "bsc",
      body.initialBalanceUsd,
    );
  }
}
