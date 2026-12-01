CREATE TABLE "WatchedWalletEvent" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "chain" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "logIndex" TEXT NOT NULL,
    "blockTime" TIMESTAMPTZ(3) NOT NULL,
    "direction" TEXT NOT NULL,
    "tokenAddress" TEXT NOT NULL,
    "tokenSymbol" TEXT,
    "tokenName" TEXT,
    "imageUrl" TEXT,
    "amountRaw" TEXT,
    "amountUi" TEXT,
    "valueUsd" TEXT,
    "counterparty" TEXT,
    "source" TEXT NOT NULL,
    "fetchedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "WatchedWalletEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WatchedWalletEvent_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "WatchedWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WatchedWalletEvent_direction_check" CHECK ("direction" IN ('BUY', 'SELL', 'TRANSFER', 'UNKNOWN'))
);
CREATE UNIQUE INDEX "WatchedWalletEvent_walletId_chain_txHash_logIndex_key" ON "WatchedWalletEvent"("walletId", "chain", "txHash", "logIndex");
CREATE INDEX "WatchedWalletEvent_chain_blockTime_id_idx" ON "WatchedWalletEvent"("chain", "blockTime", "id");
CREATE INDEX "WatchedWalletEvent_walletId_blockTime_id_idx" ON "WatchedWalletEvent"("walletId", "blockTime", "id");
CREATE TABLE "WatchCollectionJob" (
    "walletId" UUID NOT NULL,
    "cursor" JSONB NOT NULL DEFAULT '{}',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextRunAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMPTZ(3),
    "leaseToken" UUID,
    "lastAttemptAt" TIMESTAMPTZ(3),
    "lastSuccessAt" TIMESTAMPTZ(3),
    "errorCode" TEXT,
    CONSTRAINT "WatchCollectionJob_pkey" PRIMARY KEY ("walletId"),
    CONSTRAINT "WatchCollectionJob_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "WatchedWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "WatchCollectionJob_nextRunAt_idx" ON "WatchCollectionJob"("nextRunAt");
