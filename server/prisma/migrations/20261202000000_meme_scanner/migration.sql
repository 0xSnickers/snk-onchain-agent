-- CreateTable
CREATE TABLE "ScannerSnapshot" (
    "id" UUID NOT NULL,
    "chain" TEXT NOT NULL,
    "tokenAddress" TEXT NOT NULL,
    "tokenAddressNormalized" TEXT NOT NULL,
    "symbol" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT,
    "platform" TEXT,
    "source" TEXT NOT NULL,
    "priceUsd" DOUBLE PRECISION,
    "liquidityUsd" DOUBLE PRECISION,
    "marketCapUsd" DOUBLE PRECISION,
    "volume1hUsd" DOUBLE PRECISION,
    "volume24hUsd" DOUBLE PRECISION,
    "change1hPercent" DOUBLE PRECISION,
    "holders" INTEGER,
    "buys1h" INTEGER,
    "sells1h" INTEGER,
    "smartWalletBuys" INTEGER,
    "smartWalletSells" INTEGER,
    "smartWalletNetUsd" DOUBLE PRECISION,
    "top10HolderPercent" DOUBLE PRECISION,
    "isHoneypot" BOOLEAN,
    "renounced" BOOLEAN,
    "poolBurnedRatio" DOUBLE PRECISION,
    "launchpadProgress" DOUBLE PRECISION,
    "rankPosition" INTEGER,
    "tokenCreatedAt" TIMESTAMPTZ(3),
    "sampledAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScannerSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScannerSignal" (
    "id" UUID NOT NULL,
    "chain" TEXT NOT NULL,
    "tokenAddress" TEXT NOT NULL,
    "tokenAddressNormalized" TEXT NOT NULL,
    "symbol" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT,
    "platform" TEXT,
    "url" TEXT NOT NULL DEFAULT '',
    "lifecycleStage" TEXT NOT NULL DEFAULT 'SECONDARY_ACTIVE',
    "state" TEXT NOT NULL DEFAULT 'WARMING_UP',
    "tier" TEXT NOT NULL DEFAULT 'NONE',
    "marketRegime" TEXT NOT NULL DEFAULT 'NORMAL',
    "compositeScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "crossSectionalPercentile" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "priceUsd" DOUBLE PRECISION,
    "liquidityUsd" DOUBLE PRECISION,
    "marketCapUsd" DOUBLE PRECISION,
    "volume1hUsd" DOUBLE PRECISION,
    "change1hPercent" DOUBLE PRECISION,
    "holders" INTEGER,
    "smartWalletBuys1h" INTEGER NOT NULL DEFAULT 0,
    "smartWalletSells1h" INTEGER NOT NULL DEFAULT 0,
    "maxPositionUsd" DOUBLE PRECISION,
    "antiChaseDeviationPct" DOUBLE PRECISION,
    "snapshotCount" INTEGER NOT NULL DEFAULT 0,
    "detailsJson" JSONB NOT NULL DEFAULT '{}',
    "triggeredAt" TIMESTAMPTZ(3),
    "triggerPriceUsd" DOUBLE PRECISION,
    "peakPriceSinceTrigger" DOUBLE PRECISION,
    "troughPriceSinceTrigger" DOUBLE PRECISION,
    "invalidatedAt" TIMESTAMPTZ(3),
    "invalidatedPriceUsd" DOUBLE PRECISION,
    "invalidationReason" TEXT,
    "firstSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastEvaluatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ScannerSignal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScannerScanRun" (
    "id" UUID NOT NULL,
    "chain" TEXT NOT NULL,
    "trigger" TEXT NOT NULL DEFAULT 'MANUAL',
    "status" TEXT NOT NULL DEFAULT 'SUCCEEDED',
    "marketRegime" TEXT NOT NULL DEFAULT 'NORMAL',
    "universeCount" INTEGER NOT NULL DEFAULT 0,
    "passedGateCount" INTEGER NOT NULL DEFAULT 0,
    "activeCount" INTEGER NOT NULL DEFAULT 0,
    "platinumCount" INTEGER NOT NULL DEFAULT 0,
    "silverCount" INTEGER NOT NULL DEFAULT 0,
    "sourcesJson" JSONB NOT NULL DEFAULT '[]',
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScannerScanRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScannerSnapshot_chain_tokenAddressNormalized_sampledAt_idx" ON "ScannerSnapshot"("chain", "tokenAddressNormalized", "sampledAt");

-- CreateIndex
CREATE INDEX "ScannerSnapshot_chain_sampledAt_idx" ON "ScannerSnapshot"("chain", "sampledAt");

-- CreateIndex
CREATE UNIQUE INDEX "ScannerSignal_chain_tokenAddressNormalized_key" ON "ScannerSignal"("chain", "tokenAddressNormalized");

-- CreateIndex
CREATE INDEX "ScannerSignal_chain_state_compositeScore_idx" ON "ScannerSignal"("chain", "state", "compositeScore");

-- CreateIndex
CREATE INDEX "ScannerSignal_chain_lastEvaluatedAt_idx" ON "ScannerSignal"("chain", "lastEvaluatedAt");

-- CreateIndex
CREATE INDEX "ScannerScanRun_chain_startedAt_idx" ON "ScannerScanRun"("chain", "startedAt");
