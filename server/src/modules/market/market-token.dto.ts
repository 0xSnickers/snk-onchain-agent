import {
  Allow,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  IsISO8601,
} from "class-validator";
import type {
  MarketSwapChain as MarketChain,
  MarketQuoteRequest,
  MarketSwapRequest,
} from "../../../../packages/contracts/src/market-swap";

export class MarketTokenQuery {
  @IsIn(["bsc", "solana"]) chain!: MarketChain;
  // Service returns TOKEN_ADDRESS_INVALID, including missing/non-string addresses.
  @Allow() address!: string;
}
export class MarketQuoteDto implements MarketQuoteRequest {
  @IsIn(["bsc", "solana"]) chain!: MarketChain;
  @Allow() tokenAddress!: string;
  @Allow() payAsset!: MarketQuoteRequest["payAsset"];
  @Allow() amount!: string;
  @IsOptional()
  @IsIn(["0.2", "0.5", "1.0"])
  slippage?: MarketQuoteRequest["slippage"];
}

export class MarketSwapDto extends MarketQuoteDto implements MarketSwapRequest {
  @Allow() confirmationText!: string;
  @IsOptional()
  @IsString()
  @MaxLength(40)
  @IsISO8601()
  quoteFetchedAt?: string;
}
