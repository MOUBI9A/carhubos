-- Client care: birthdays, special days, loyalty levels, gifts, offers, and one history of every contact.
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "birthDate" DATE;
-- Wishes and offers go only to people who said yes. NULL = nobody asked yet.
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "offersOk" BOOLEAN;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "offersAt" TIMESTAMP(3);
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "offersBy" TEXT;
ALTER TABLE "ClientProfile" ADD COLUMN IF NOT EXISTS "birthDate" DATE;
ALTER TABLE "Agency" ADD COLUMN IF NOT EXISTS "care" JSONB;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "offPercent" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "offWhy" TEXT;

CREATE TABLE IF NOT EXISTS "Campaign" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "percent" INTEGER NOT NULL DEFAULT 0,
    "until" DATE,
    "group" TEXT NOT NULL DEFAULT 'ALL',
    "stoppedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Campaign_agencyId_createdAt_idx" ON "Campaign"("agencyId", "createdAt");
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ClientGift" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "percent" INTEGER NOT NULL,
    "why" TEXT NOT NULL,
    "until" DATE NOT NULL,
    "key" TEXT,
    "bookingId" TEXT,
    "campaignId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClientGift_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ClientGift_key_key" ON "ClientGift"("key");
CREATE INDEX IF NOT EXISTS "ClientGift_customerId_until_idx" ON "ClientGift"("customerId", "until");
CREATE INDEX IF NOT EXISTS "ClientGift_agencyId_idx" ON "ClientGift"("agencyId");
CREATE INDEX IF NOT EXISTS "ClientGift_bookingId_idx" ON "ClientGift"("bookingId");
ALTER TABLE "ClientGift" ADD CONSTRAINT "ClientGift_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientGift" ADD CONSTRAINT "ClientGift_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientGift" ADD CONSTRAINT "ClientGift_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ClientGift" ADD CONSTRAINT "ClientGift_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Every message, call and note about a client. A message waits here until it is sent.
CREATE TABLE IF NOT EXISTS "ClientContact" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'DONE',
    "key" TEXT,
    "text" TEXT,
    "bookingId" TEXT,
    "giftId" TEXT,
    "campaignId" TEXT,
    "byId" TEXT,
    "ends" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClientContact_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ClientContact_key_key" ON "ClientContact"("key");
CREATE INDEX IF NOT EXISTS "ClientContact_agencyId_state_channel_idx" ON "ClientContact"("agencyId", "state", "channel");
CREATE INDEX IF NOT EXISTS "ClientContact_customerId_createdAt_idx" ON "ClientContact"("customerId", "createdAt");
CREATE INDEX IF NOT EXISTS "ClientContact_campaignId_idx" ON "ClientContact"("campaignId");
CREATE INDEX IF NOT EXISTS "ClientContact_channel_doneAt_idx" ON "ClientContact"("channel", "doneAt");
ALTER TABLE "ClientContact" ADD CONSTRAINT "ClientContact_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientContact" ADD CONSTRAINT "ClientContact_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientContact" ADD CONSTRAINT "ClientContact_giftId_fkey" FOREIGN KEY ("giftId") REFERENCES "ClientGift"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ClientContact" ADD CONSTRAINT "ClientContact_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Private tables: only the API reads them, never the Supabase Data API.
DO $$
DECLARE client_role text; t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Campaign', 'ClientGift', 'ClientContact'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', t);
    FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', t, client_role);
    END LOOP;
  END LOOP;
END $$;
