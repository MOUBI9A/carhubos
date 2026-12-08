-- CreateTable
CREATE TABLE "CustomerInvite" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,
    "consumedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "agencyId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,

    CONSTRAINT "CustomerInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomerInvite_tokenHash_key" ON "CustomerInvite"("tokenHash");

-- CreateIndex
CREATE INDEX "CustomerInvite_agencyId_idx" ON "CustomerInvite"("agencyId");

-- CreateIndex
CREATE INDEX "CustomerInvite_customerId_idx" ON "CustomerInvite"("customerId");

-- CreateIndex
CREATE INDEX "CustomerInvite_status_idx" ON "CustomerInvite"("status");

-- CreateIndex
CREATE INDEX "CustomerInvite_expiresAt_idx" ON "CustomerInvite"("expiresAt");

-- AddForeignKey
ALTER TABLE "CustomerInvite" ADD CONSTRAINT "CustomerInvite_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerInvite" ADD CONSTRAINT "CustomerInvite_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Private-table posture (pattern from 20261111190000_private_feature_tables_rls):
-- the NestJS API uses Prisma with a privileged role and enforces agency /
-- renter authorization; token hashes must never be directly accessible from
-- the Supabase anon/authenticated Data API (PostgREST).
ALTER TABLE public."CustomerInvite" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public."CustomerInvite" FROM PUBLIC;
DO $$
DECLARE
  client_role text;
BEGIN
  FOR client_role IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I',
      'CustomerInvite', client_role
    );
  END LOOP;
END $$;
