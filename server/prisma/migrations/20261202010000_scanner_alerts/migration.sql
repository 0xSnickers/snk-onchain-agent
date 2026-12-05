-- CreateTable
CREATE TABLE "ScannerAlert" (
    "id" UUID NOT NULL,
    "chain" TEXT NOT NULL,
    "signalId" UUID NOT NULL,
    "tokenAddress" TEXT NOT NULL,
    "symbol" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL,
    "fromState" TEXT NOT NULL,
    "toState" TEXT NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'NONE',
    "priceUsd" DOUBLE PRECISION,
    "maxPositionUsd" DOUBLE PRECISION,
    "reason" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMPTZ(3),

    CONSTRAINT "ScannerAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScannerAlert_chain_createdAt_idx" ON "ScannerAlert"("chain", "createdAt");

-- CreateIndex
CREATE INDEX "ScannerAlert_signalId_kind_createdAt_idx" ON "ScannerAlert"("signalId", "kind", "createdAt");
