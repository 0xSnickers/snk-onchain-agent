-- AlterTable
ALTER TABLE "ScannerSnapshot" ADD COLUMN "renouncedFreeze" BOOLEAN,
ADD COLUMN "bundlerRatePercent" DOUBLE PRECISION,
ADD COLUMN "ratTraderPercent" DOUBLE PRECISION,
ADD COLUMN "devHoldPercent" DOUBLE PRECISION,
ADD COLUMN "sellTaxPercent" DOUBLE PRECISION;
