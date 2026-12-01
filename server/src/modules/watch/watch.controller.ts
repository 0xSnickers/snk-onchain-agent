import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  WatchWalletCreate,
  WatchWalletPatch,
  WatchWalletQuery,
} from "./watch.dto";
import { WatchService } from "./watch.service";

@Controller("watch/wallets")
export class WatchController {
  constructor(private readonly service: WatchService) {}
  @Get() list(@Query() query: WatchWalletQuery) {
    return this.service.list(query.chain);
  }
  @Post() create(@Body() input: WatchWalletCreate) {
    return this.service.create(input);
  }
  @Patch(":id") update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() input: WatchWalletPatch,
  ) {
    return this.service.update(id, input);
  }
  @Delete(":id") delete(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.delete(id);
  }
}
