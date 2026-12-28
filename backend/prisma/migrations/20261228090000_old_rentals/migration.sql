-- Rentals from the years before CarHub. Private to the agency that wrote them.
CREATE TABLE "OldRental" (
    "id" TEXT NOT NULL,
    "car" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "price" DECIMAL(12,2),
    "contractNumber" TEXT,
    "note" TEXT,
    "paper" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "customerId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    CONSTRAINT "OldRental_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OldRental_agencyId_startDate_idx" ON "OldRental"("agencyId", "startDate");
CREATE INDEX "OldRental_customerId_startDate_idx" ON "OldRental"("customerId", "startDate");
ALTER TABLE "OldRental" ADD CONSTRAINT "OldRental_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OldRental" ADD CONSTRAINT "OldRental_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Private table: only the API reads it, never the Supabase Data API.
DO $$
DECLARE
  client_role text;
BEGIN
  ALTER TABLE public."OldRental" ENABLE ROW LEVEL SECURITY;
  REVOKE ALL PRIVILEGES ON TABLE public."OldRental" FROM PUBLIC;
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public."OldRental" FROM %I', client_role);
  END LOOP;
END $$;
