-- One person edits a car at a time, clients can ask to keep a car longer, and
-- every reminder email goes out once. Everything here is additive.
ALTER TABLE "Agency" ADD COLUMN IF NOT EXISTS "emailLanguage" TEXT NOT NULL DEFAULT 'fr';
ALTER TABLE "Agency" ADD COLUMN IF NOT EXISTS "insuranceUrl" TEXT;
ALTER TABLE "Agency" ADD COLUMN IF NOT EXISTS "remindClients" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "EditLock" (
  "id" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "userName" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EditLock_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ExtensionRequest" (
  "id" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  "oldEndDate" TIMESTAMP(3) NOT NULL,
  "newEndDate" TIMESTAMP(3) NOT NULL,
  "extraPrice" DECIMAL(12,2) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decidedAt" TIMESTAMP(3),
  CONSTRAINT "ExtensionRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExtensionRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ExtensionRequest_bookingId_status_idx" ON "ExtensionRequest"("bookingId", "status");
CREATE INDEX IF NOT EXISTS "ExtensionRequest_agencyId_status_idx" ON "ExtensionRequest"("agencyId", "status");

CREATE TABLE IF NOT EXISTS "SentReminder" (
  "key" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SentReminder_pkey" PRIMARY KEY ("key")
);
CREATE INDEX IF NOT EXISTS "SentReminder_agencyId_createdAt_idx" ON "SentReminder"("agencyId", "createdAt");

-- Private tables: only the API reads them, never the Supabase Data API.
DO $$
DECLARE
  feature_table text;
  client_role text;
BEGIN
  FOREACH feature_table IN ARRAY ARRAY['EditLock', 'ExtensionRequest', 'SentReminder']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', feature_table);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', feature_table);
    FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
    LOOP
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', feature_table, client_role);
    END LOOP;
  END LOOP;
END $$;
