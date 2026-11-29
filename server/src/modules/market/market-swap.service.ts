import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { MarketQuoteService } from "./market-quote.service";
import type {
  MarketSwapRequest,
  MarketSwapResult,
} from "../../../../packages/contracts/src/market-swap";

@Injectable()
export class MarketSwapService {
  constructor(private readonly quotes: MarketQuoteService) {}
  async swap(input: MarketSwapRequest): Promise<MarketSwapResult> {
    if (
      typeof input.confirmationText !== "string" ||
      input.confirmationText !== `确认兑换 ${input.amount} ${input.payAsset}`
    )
      throw new AppError(
        "CONFIRM_REQUIRED",
        "Enter the exact swap confirmation: 确认兑换 {amount} {payAsset}",
        409,
      );
    this.quotes.validate(input);
    if (input.quoteFetchedAt !== undefined) {
      const fetched = Date.parse(input.quoteFetchedAt);
      if (
        !Number.isFinite(fetched) ||
        fetched > Date.now() ||
        Date.now() - fetched >= 15000
      )
        throw new AppError(
          "QUOTE_EXPIRED",
          "Displayed quote has expired; request a new quote",
          409,
        );
    }
    // Release policy: no execution provider is wired, regardless of the env gate.
    throw new AppError(
      "EXECUTION_DISABLED",
      "Market execution is unavailable in this release; quotes are read-only",
      409,
    );
  }
}
