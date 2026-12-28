-- "Messages for clients": which message about which rental was already sent, so nobody gets it twice.
-- The text itself is not kept.
CREATE TABLE IF NOT EXISTS "ClientMessage" (
    "bookingId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "sentById" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClientMessage_pkey" PRIMARY KEY ("bookingId", "kind")
);
CREATE INDEX IF NOT EXISTS "ClientMessage_agencyId_sentAt_idx" ON "ClientMessage"("agencyId", "sentAt");
ALTER TABLE "ClientMessage" ADD CONSTRAINT "ClientMessage_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Private table: only the API reads it, never the Supabase Data API.
DO $$
DECLARE client_role text;
BEGIN
  ALTER TABLE public."ClientMessage" ENABLE ROW LEVEL SECURITY;
  REVOKE ALL PRIVILEGES ON TABLE public."ClientMessage" FROM PUBLIC;
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public."ClientMessage" FROM %I', client_role);
  END LOOP;
END $$;
