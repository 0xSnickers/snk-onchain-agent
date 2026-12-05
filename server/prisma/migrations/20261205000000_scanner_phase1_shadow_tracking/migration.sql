-- AlterTable
ALTER TABLE "ScannerSignal" ADD COLUMN "triggeredTier" TEXT,
ADD COLUMN "postInvalidationLowUsd" DOUBLE PRECISION;

-- Backfill triggeredTier for existing triggered signals where tier is still PLATINUM/SILVER
UPDATE "ScannerSignal"
SET "triggeredTier" = "tier"
WHERE "triggeredAt" IS NOT NULL
  AND "triggeredTier" IS NULL
  AND "tier" IN ('PLATINUM', 'SILVER');
