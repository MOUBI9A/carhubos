-- Every agency has its own website, and its free cars are on the CarHub marketplace.
ALTER TABLE "Agency"
  ADD COLUMN "siteOn" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "marketOn" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "tagline" TEXT,
  ADD COLUMN "about" TEXT,
  ADD COLUMN "coverUrl" TEXT,
  ADD COLUMN "siteColor" TEXT NOT NULL DEFAULT 'violet',
  ADD COLUMN "openDays" INTEGER[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6],
  ADD COLUMN "openFrom" TEXT NOT NULL DEFAULT '09:00',
  ADD COLUMN "openTo" TEXT NOT NULL DEFAULT '19:00',
  ADD COLUMN "services" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "minAge" INTEGER,
  ADD COLUMN "licenseYears" INTEGER,
  ADD COLUMN "instagram" TEXT,
  ADD COLUMN "facebook" TEXT,
  ADD COLUMN "tiktok" TEXT;

ALTER TABLE "Car"
  ADD COLUMN "photos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "category" TEXT,
  ADD COLUMN "seats" INTEGER,
  ADD COLUMN "onWebsite" BOOLEAN NOT NULL DEFAULT true;

-- A visitor asks for a car. It does not block the car: the agency says yes first.
CREATE TABLE "WebRequest" (
  "id" TEXT NOT NULL,
  "startDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3) NOT NULL,
  "price" DECIMAL(12,2) NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "email" TEXT,
  "message" TEXT,
  "locale" TEXT NOT NULL DEFAULT 'fr',
  "source" TEXT NOT NULL DEFAULT 'SITE',
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "handledAt" TIMESTAMP(3),
  "handledById" TEXT,
  "carId" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  "bookingId" TEXT,
  CONSTRAINT "WebRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WebRequest_bookingId_key" ON "WebRequest"("bookingId");
CREATE INDEX "WebRequest_agencyId_status_createdAt_idx" ON "WebRequest"("agencyId", "status", "createdAt");
CREATE INDEX "WebRequest_carId_idx" ON "WebRequest"("carId");
ALTER TABLE "WebRequest" ADD CONSTRAINT "WebRequest_carId_fkey" FOREIGN KEY ("carId") REFERENCES "Car"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WebRequest" ADD CONSTRAINT "WebRequest_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WebRequest" ADD CONSTRAINT "WebRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- How many people open the website of an agency, one line per day. No personal data.
CREATE TABLE "SiteVisit" (
  "agencyId" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "views" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "SiteVisit_pkey" PRIMARY KEY ("agencyId", "day"),
  CONSTRAINT "SiteVisit_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The agencies that are already here get their website name too: "Rima Car" becomes "rima-car".
WITH named AS (
  SELECT "id", COALESCE(NULLIF(trim(both '-' from regexp_replace(translate(lower("name"), 'àáâãäçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaceeeeiiiinooooouuuuyy'), '[^a-z0-9]+', '-', 'g')), ''), 'agency') AS base
  FROM "Agency" WHERE "subdomain" IS NULL AND "deletedAt" IS NULL
)
UPDATE "Agency" a
SET "subdomain" = left(n.base, 40) || CASE
  WHEN length(n.base) < 3
    OR EXISTS (SELECT 1 FROM "Agency" x WHERE x."subdomain" = left(n.base, 40))
    OR (SELECT count(*) FROM named m WHERE left(m.base, 40) = left(n.base, 40)) > 1
  THEN '-' || left(a."id", 4) ELSE '' END
FROM named n WHERE n."id" = a."id";

-- Private tables: only the API reads them, never the Supabase Data API.
DO $$
DECLARE
  feature_table text;
  client_role text;
BEGIN
  FOREACH feature_table IN ARRAY ARRAY['WebRequest', 'SiteVisit']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', feature_table);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', feature_table);
    FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
    LOOP
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', feature_table, client_role);
    END LOOP;
  END LOOP;
END $$;
