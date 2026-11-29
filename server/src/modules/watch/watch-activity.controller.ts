import {
  Controller,
  Get,
  Optional,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import type { Request, Response } from "express";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { AppError } from "../../common/http";
import {
  WatchActivityQuery,
  WatchWalletActivityQuery,
} from "./watch-activity.dto";
import { WatchActivityService } from "./watch-activity.service";
import { WatchRadarService } from "./watch-radar.service";
import { WatchStreamBus } from "./watch-stream.bus";

const ALLOWED_RADAR_WINDOWS = new Set([15, 60, 360, 1440]);

@Controller("watch")
export class WatchActivityController {
  constructor(
    private readonly service: WatchActivityService,
    @Optional() private readonly stream?: WatchStreamBus,
    @Optional() private readonly radar?: WatchRadarService,
  ) {}
  @Get("activity") list(@Query() query: WatchActivityQuery) {
    return this.service.list(query.chain, query);
  }
  @Get("radar")
  radarSignals(
    @Query("chain") chainRaw: string | undefined,
    @Query("windowMinutes") windowRaw: string | undefined,
    @Query("minWallets") minWalletsRaw: string | undefined,
  ) {
    if (chainRaw !== "bsc" && chainRaw !== "solana") {
      throw new AppError("VALIDATION_ERROR", "chain must be bsc or solana", 400);
    }
    const windowMinutes = windowRaw ? Number(windowRaw) : 60;
    if (!Number.isInteger(windowMinutes) || !ALLOWED_RADAR_WINDOWS.has(windowMinutes)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "windowMinutes must be one of 15, 60, 360, 1440",
        400,
      );
    }
    const minWallets = minWalletsRaw ? Number(minWalletsRaw) : 2;
    if (!Number.isInteger(minWallets) || minWallets < 2 || minWallets > 10) {
      throw new AppError(
        "VALIDATION_ERROR",
        "minWallets must be an integer between 2 and 10",
        400,
      );
    }
    return this.radar!.listConvergenceBuys(chainRaw, windowMinutes, minWallets);
  }
  @Get("wallets/:id/activity") wallet(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() query: WatchWalletActivityQuery,
  ) {
    return this.service.wallet(id, query);
  }
  @Get("stream")
  watchStream(
    @Query("chain") chainRaw: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    let chain: ActiveWatchChain | undefined;
    if (chainRaw !== undefined && chainRaw !== "") {
      if (chainRaw !== "bsc" && chainRaw !== "solana") {
        throw new AppError(
          "VALIDATION_ERROR",
          "chain must be bsc or solana",
          400,
        );
      }
      chain = chainRaw;
    }
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    res.write(
      `event: connected\ndata: ${JSON.stringify({ chain: chain ?? "all", connectedAt: new Date().toISOString() })}\n\n`,
    );

    const unsubscribe = this.stream?.subscribe(chain, (update) => {
      if (res.writableEnded) return;
      res.write(`event: activity\ndata: ${JSON.stringify(update)}\n\n`);
    });
    const ping = setInterval(() => {
      if (!res.writableEnded) res.write(": ping\n\n");
    }, 25_000);
    ping.unref();

    req.on("close", () => {
      clearInterval(ping);
      unsubscribe?.();
    });
  }
}
