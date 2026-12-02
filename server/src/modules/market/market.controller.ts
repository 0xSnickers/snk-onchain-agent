import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Query,
  Param,
  ParseUUIDPipe,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { MarketOrderService } from "./market-order.service";
import {
  MarketTokenQuery,
  MarketQuoteDto,
  MarketSwapDto,
} from "./market-token.dto";
import { MarketSwapService } from "./market-swap.service";
import { MarketTokenService } from "./market-token.service";
import { MarketQuoteService } from "./market-quote.service";
import { MarketNativePricesService } from "./market-native-prices.service";
import { MarketService } from "./market.service";
import { MarketKlineMarksService } from "./market-kline-marks.service";
import {
  MarketQuery,
  MarketChainQuery,
  KlineQuery,
  KlineMarksQuery,
  KlineAvatarQuery,
  AgentLaunchQuery,
} from "./market.dto";
import { AgentLaunchService } from "./agent-launch.service";
@Controller("market")
export class MarketController {
  constructor(
    private readonly market: MarketService,
    private readonly launches: AgentLaunchService,
    private readonly tokenLookup: MarketTokenService,
    private readonly quotes: MarketQuoteService,
    private readonly swaps: MarketSwapService,
    private readonly orders: MarketOrderService,
    private readonly klineMarks: MarketKlineMarksService,
    private readonly nativePricesService: MarketNativePricesService,
  ) {}
  @Get("native-prices")
  @Header("Cache-Control", "no-store")
  nativePrices() {
    return this.nativePricesService.current();
  }
  @Get("token") token(@Query() query: MarketTokenQuery) {
    return this.tokenLookup.resolve(query.chain, query.address);
  }
  @Post("quote") @HttpCode(200) quote(@Body() body: MarketQuoteDto) {
    return this.quotes.quote(body);
  }
  @Post("swap") @HttpCode(200) swap(@Body() body: MarketSwapDto) {
    return this.swaps.swap(body);
  }
  @Get("swaps/:id") order(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.orders.status(id);
  }
  @Get("agent-launches") agentLaunches(@Query() _query: AgentLaunchQuery) {
    void _query;
    return this.launches.list();
  }
  @Get("pairs") search(@Query() query: MarketQuery) {
    return this.market.search(query.q, query.chain);
  }
  @Get("tokens") tokens(@Query() query: MarketChainQuery) {
    return this.market.trending(query.chain);
  }
  @Get("kline") kline(@Query() query: KlineQuery) {
    return this.market.kline(
      query.chain,
      query.address,
      query.resolution,
      query.from,
      query.to,
      query.source,
    );
  }
  @Get("kline/marks") marks(@Query() query: KlineMarksQuery) {
    return this.klineMarks.getMarks(
      query.chain as "bsc" | "solana",
      query.address,
      query.from,
      query.to,
    );
  }
  @Get("kline/avatar")
  async avatar(@Query() query: KlineAvatarQuery, @Res() res: Response) {
    const { contentType, body } = await this.klineMarks.proxyAvatar(query.url);
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=1800");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.send(body);
  }
}
