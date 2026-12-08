-- P1-04 Slice 2 (design PR #60 §3.1/§5.1/§5.2; founder decisions
-- 2026-12-08: factor=TOTP, OWNER grace=30d): TOTP second factor for
-- ROOT_ADMIN/OWNER. Additive only — nullable columns + one new table;
-- the pending-enrolment secret is AES-256-GCM ciphertext, recovery codes
-- exist only as SHA-256 hashes (see MfaService).

-- AddColumns (all nullable / defaulted: existing rows are unenrolled,
-- totpEnabledAt stays null, so pre-deploy tokens keep passing the guard
-- until the user's first post-deploy password login arms the MFA flow)
ALTER TABLE "User" ADD COLUMN "totpSecretEncrypted" TEXT;
ALTER TABLE "User" ADD COLUMN "totpEnabledAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "totpLastUsedStep" INTEGER;
ALTER TABLE "User" ADD COLUMN "totpLastUsedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "totpFailedAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "totpLockedUntil" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "mfaRequiredFrom" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MfaRecoveryCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MfaRecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MfaRecoveryCode_codeHash_key" ON "MfaRecoveryCode"("codeHash");

-- CreateIndex
CREATE INDEX "MfaRecoveryCode_userId_idx" ON "MfaRecoveryCode"("userId");

-- AddForeignKey
ALTER TABLE "MfaRecoveryCode" ADD CONSTRAINT "MfaRecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Private-table posture (pattern from 20261111190000_private_feature_tables_rls
-- / 20261208120000_add_customer_invite): the NestJS API uses Prisma with a
-- privileged role and enforces authorization; recovery-code hashes must
-- never be directly accessible from the Supabase anon/authenticated Data
-- API (PostgREST).
ALTER TABLE public."MfaRecoveryCode" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public."MfaRecoveryCode" FROM PUBLIC;
DO $$
DECLARE
  client_role text;
BEGIN
  FOR client_role IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I',
      'MfaRecoveryCode', client_role
    );
  END LOOP;
END $$;
