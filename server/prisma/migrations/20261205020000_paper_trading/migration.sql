-- CreateTable
CREATE TABLE "PaperPortfolio" (
    "id" UUID NOT NULL,
    "chain" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "strategyMode" TEXT NOT NULL DEFAULT 'FUSION',
    "initialBalanceUsd" DOUBLE PRECISION NOT NULL DEFAULT 1000,
    "cashUsd" DOUBLE PRECISION NOT NULL DEFAULT 1000,
    "configJson" JSONB NOT NULL DEFAULT '{}',
    "resetAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PaperPortfolio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperPosition" (
    "id" UUID NOT NULL,
    "portfolioId" UUID NOT NULL,
    "chain" TEXT NOT NULL,
    "tokenAddress" TEXT NOT NULL,
    "tokenAddressNormalized" TEXT NOT NULL,
    "symbol" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "entrySource" TEXT NOT NULL DEFAULT 'FUSION',
    "signalId" TEXT,
    "entryPriceUsd" DOUBLE PRECISION NOT NULL,
    "currentPriceUsd" DOUBLE PRECISION NOT NULL,
    "peakPriceUsd" DOUBLE PRECISION NOT NULL,
    "initialQuantity" DOUBLE PRECISION NOT NULL,
    "remainingQuantity" DOUBLE PRECISION NOT NULL,
    "costUsd" DOUBLE PRECISION NOT NULL,
    "remainingCostUsd" DOUBLE PRECISION NOT NULL,
    "realizedPnlUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "partialExitTaken" BOOLEAN NOT NULL DEFAULT false,
    "exitReason" TEXT,
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PaperPosition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperTrade" (
    "id" UUID NOT NULL,
    "portfolioId" UUID NOT NULL,
    "positionId" UUID NOT NULL,
    "chain" TEXT NOT NULL,
    "tokenAddress" TEXT NOT NULL,
    "symbol" TEXT NOT NULL DEFAULT '',
    "side" TEXT NOT NULL,
    "entrySource" TEXT NOT NULL DEFAULT 'FUSION',
    "priceUsd" DOUBLE PRECISION NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "grossUsd" DOUBLE PRECISION NOT NULL,
    "feeUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "slippageUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "gasUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "netUsd" DOUBLE PRECISION NOT NULL,
    "realizedPnlUsd" DOUBLE PRECISION,
    "reason" TEXT NOT NULL DEFAULT '',
    "signalId" TEXT,
    "executedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperTrade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperEquitySnapshot" (
    "id" UUID NOT NULL,
    "portfolioId" UUID NOT NULL,
    "chain" TEXT NOT NULL,
    "totalEquityUsd" DOUBLE PRECISION NOT NULL,
    "cashUsd" DOUBLE PRECISION NOT NULL,
    "positionsValueUsd" DOUBLE PRECISION NOT NULL,
    "unrealizedPnlUsd" DOUBLE PRECISION NOT NULL,
    "realizedPnlUsd" DOUBLE PRECISION NOT NULL,
    "roiPct" DOUBLE PRECISION NOT NULL,
    "drawdownPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sampledAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperEquitySnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaperPortfolio_chain_key" ON "PaperPortfolio"("chain");

-- CreateIndex
CREATE INDEX "PaperPosition_portfolioId_status_openedAt_idx" ON "PaperPosition"("portfolioId", "status", "openedAt");

-- CreateIndex
CREATE INDEX "PaperPosition_portfolioId_tokenAddressNormalized_closedAt_idx" ON "PaperPosition"("portfolioId", "tokenAddressNormalized", "closedAt");

-- CreateIndex
CREATE INDEX "PaperTrade_portfolioId_executedAt_idx" ON "PaperTrade"("portfolioId", "executedAt");

-- CreateIndex
CREATE INDEX "PaperTrade_positionId_executedAt_idx" ON "PaperTrade"("positionId", "executedAt");

-- CreateIndex
CREATE INDEX "PaperEquitySnapshot_portfolioId_sampledAt_idx" ON "PaperEquitySnapshot"("portfolioId", "sampledAt");

-- AddForeignKey
ALTER TABLE "PaperPosition" ADD CONSTRAINT "PaperPosition_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "PaperPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperTrade" ADD CONSTRAINT "PaperTrade_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "PaperPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperTrade" ADD CONSTRAINT "PaperTrade_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "PaperPosition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperEquitySnapshot" ADD CONSTRAINT "PaperEquitySnapshot_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "PaperPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
