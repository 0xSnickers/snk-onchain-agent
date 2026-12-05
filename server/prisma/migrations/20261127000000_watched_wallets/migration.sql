-- CreateTable
CREATE TABLE "WatchedWallet" (
    "id" UUID NOT NULL,
    "chain" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "addressNormalized" TEXT NOT NULL,
    "label" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WatchedWallet_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WatchedWallet_chain_createdAt_idx" ON "WatchedWallet"("chain", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WatchedWallet_chain_addressNormalized_key" ON "WatchedWallet"("chain", "addressNormalized");

