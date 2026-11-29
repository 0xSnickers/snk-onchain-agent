import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";

export class WatchWalletQuery {
  @IsIn(["bsc", "solana"]) chain: ActiveWatchChain;
}
export class WatchWalletPatch {
  @IsOptional() @IsString() @MaxLength(64) label?: string | null;
  @IsOptional() @IsString() @MaxLength(280) note?: string | null;
}
export class WatchWalletCreate extends WatchWalletPatch {
  @IsIn(["bsc", "solana"]) chain: ActiveWatchChain;
  @IsString() @MinLength(1) @MaxLength(64) address: string;
}
