ALTER TABLE "WatchedWalletEvent"
  ADD COLUMN "tradeId" TEXT,
  ADD COLUMN "tradeAmountUi" TEXT,
  ADD COLUMN "quoteTokenAddress" TEXT,
  ADD COLUMN "quoteTokenSymbol" TEXT,
  ADD COLUMN "quoteAmountUi" TEXT,
  ADD COLUMN "priceQuote" TEXT,
  ADD COLUMN "metadataSource" TEXT,
  ADD COLUMN "metadataFetchedAt" TIMESTAMPTZ(3),
  ADD COLUMN "metadataErrorCode" TEXT;
