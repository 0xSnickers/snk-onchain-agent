CREATE TABLE "WatchDayJob" (
  "walletId" UUID NOT NULL REFERENCES "WatchedWallet"("id") ON DELETE CASCADE,
  "date" VARCHAR(10) NOT NULL,
  "fromTime" TIMESTAMPTZ(3) NOT NULL,
  "toTime" TIMESTAMPTZ(3) NOT NULL,
  "cursor" JSONB NOT NULL DEFAULT '{}',
  "complete" BOOLEAN NOT NULL DEFAULT false,
  "coveredThrough" TIMESTAMPTZ(3),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextRunAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedUntil" TIMESTAMPTZ(3),
  "leaseToken" UUID,
  "lastAttemptAt" TIMESTAMPTZ(3),
  "lastSuccessAt" TIMESTAMPTZ(3),
  "errorCode" TEXT,
  PRIMARY KEY ("walletId", "date"),
  CONSTRAINT "WatchDayJob_window_check" CHECK ("fromTime" < "toTime")
);
CREATE INDEX "WatchDayJob_nextRunAt_idx" ON "WatchDayJob"("nextRunAt");
