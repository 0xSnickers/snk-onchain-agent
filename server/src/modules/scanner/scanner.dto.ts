import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from "class-validator";

export class ScannerBoardQueryDto {
  @IsOptional()
  @IsIn(["bsc", "solana"])
  chain?: "bsc" | "solana";

  @IsOptional()
  @IsIn([
    "ALL",
    "ACTIVE",
    "PLATINUM",
    "SILVER",
    "CANDIDATE",
    "WARMING_UP",
    "COOLING",
    "INVALIDATED",
    "BLOCKED",
  ])
  state?: string;

  @IsOptional()
  @IsIn(["ALL", "LAUNCHPAD_PRE", "MIGRATED_FRESH", "SECONDARY_ACTIVE"])
  stage?: string;
}

export class ScannerTriggerBodyDto {
  @IsOptional()
  @IsIn(["bsc", "solana"])
  chain?: "bsc" | "solana";
}

export class ScannerSignalParamDto {
  @IsUUID()
  id!: string;
}

export class ScannerShadowReportQueryDto {
  @IsOptional()
  @IsIn(["bsc", "solana"])
  chain?: "bsc" | "solana";

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  days?: number;
}
