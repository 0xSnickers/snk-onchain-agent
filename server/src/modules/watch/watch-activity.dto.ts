import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import type {
  ActiveWatchChain,
  WatchActivityFilter,
} from "../../../../packages/contracts/src/watch";
export class WatchWalletActivityQuery {
  @IsOptional() @IsIn(["ALL", "BUY", "SELL", "TRADE"]) direction: WatchActivityFilter =
    "ALL";
  @IsOptional() @IsString() @MaxLength(10) date?: string;
  @IsOptional() @IsString() @MaxLength(1024) cursor?: string;
}
export class WatchActivityQuery extends WatchWalletActivityQuery {
  @IsIn(["bsc", "solana"]) chain: ActiveWatchChain;
}
