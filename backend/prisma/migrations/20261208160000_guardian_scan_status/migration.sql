-- CreateEnum
CREATE TYPE "GuardianScanStatus" AS ENUM ('PENDING', 'CLEAN', 'INFECTED', 'UNSCANNED', 'SKIPPED');

-- Add columns (additive, expand-contract safe: existing rows default to
-- UNSCANNED and the metadata columns are nullable).
ALTER TABLE "GuardianUploadIntent"
    ADD COLUMN "scanStatus" "GuardianScanStatus" NOT NULL DEFAULT 'UNSCANNED',
    ADD COLUMN "scannedAt" TIMESTAMP(3),
    ADD COLUMN "scanEngineVersion" TEXT,
    ADD COLUMN "scanResultDetail" TEXT;

-- Terminal scan outcomes are always timestamped; bounded free text mirrors
-- the other intent constraints. PENDING/UNSCANNED may carry the last
-- attempt time (PENDING) or none (UNSCANNED).
ALTER TABLE "GuardianUploadIntent"
  ADD CONSTRAINT "GuardianUploadIntent_scan_check" CHECK (
    ("scanStatus" IN ('CLEAN', 'INFECTED', 'SKIPPED') AND "scannedAt" IS NOT NULL)
    OR ("scanStatus" IN ('PENDING', 'UNSCANNED'))
  ),
  ADD CONSTRAINT "GuardianUploadIntent_scan_detail_check" CHECK (
    ("scanResultDetail" IS NULL OR char_length("scanResultDetail") <= 500)
    AND ("scanEngineVersion" IS NULL OR char_length("scanEngineVersion") <= 200)
  );
