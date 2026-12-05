import { Type } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from "class-validator";

export class PaperChainQueryDto {
  @IsOptional()
  @IsIn(["bsc", "solana"])
  chain?: "bsc" | "solana";
}

export class PaperAnalyticsQueryDto {
  @IsOptional()
  @IsIn(["bsc", "solana"])
  chain?: "bsc" | "solana";

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number;
}

export class PaperConfigPatchDto {
  @IsOptional()
  @IsIn(["bsc", "solana"])
  chain?: "bsc" | "solana";

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsIn(["FUSION", "SCANNER_ONLY", "RADAR_FIRST"])
  strategyMode?: "FUSION" | "SCANNER_ONLY" | "RADAR_FIRST";

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(15)
  @Max(10_000)
  maxPositionUsd?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.02)
  @Max(0.5)
  maxPositionPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  maxOpenPositions?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(50)
  dailyLossLimitPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(1440)
  reentryCooldownMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(240)
  radarWindowMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  minRadarWallets?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(3)
  fusionBoostMultiplier?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(10)
  @Max(500)
  takeProfitPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(5)
  @Max(50)
  trailingStopPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(5)
  @Max(60)
  stopLossPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(72)
  maxHoldHours?: number;
}

export class PaperResetBodyDto {
  @IsOptional()
  @IsIn(["bsc", "solana"])
  chain?: "bsc" | "solana";

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(100)
  @Max(1_000_000)
  initialBalanceUsd?: number;
}

export class PaperPositionParamDto {
  @IsUUID()
  id!: string;
}
