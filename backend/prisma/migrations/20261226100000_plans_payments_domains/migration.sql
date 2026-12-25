-- Plans with real limits, payment by bank transfer, and the own domain of an agency.
ALTER TABLE "Plan"
  ADD COLUMN "maxEmails" INTEGER,
  ADD COLUMN "maxWhatsapp" INTEGER,
  ADD COLUMN "maxAi" INTEGER,
  ADD COLUMN "maxStorageMb" INTEGER;

INSERT INTO "Plan" ("id", "key", "name", "description", "priceMonthly", "maxCars", "maxStaff", "maxBookingsPerMonth", "maxEmails", "maxWhatsapp", "maxAi", "maxStorageMb", "features", "isPublic", "sortOrder", "updatedAt") VALUES
  (gen_random_uuid()::text, 'BETA', 'Beta', 'Everything, free, until the sales are open.', 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL, ARRAY['*']::text[], false, 0, now()),
  (gen_random_uuid()::text, 'FREE', 'Free', 'To try CarHub with a few cars.', 0, 3, 1, 15, 30, 0, 0, 200, ARRAY['trust_network']::text[], true, 1, now()),
  (gen_random_uuid()::text, 'MINI', 'Mini', 'For one person with a small fleet.', 149, 8, 2, 60, 200, 0, 0, 1000, ARRAY['trust_network']::text[], true, 2, now()),
  (gen_random_uuid()::text, 'STARTER', 'Starter', 'For a small agency that is starting.', 299, 15, 4, 200, 800, 100, 0, 3000, ARRAY['trust_network','own_domain']::text[], true, 3, now()),
  (gen_random_uuid()::text, 'PRO', 'Pro', 'For an agency that is growing.', 799, 50, 10, 1000, 4000, 500, 300, 15000, ARRAY['trust_network','own_domain','no_branding','hub']::text[], true, 4, now()),
  (gen_random_uuid()::text, 'BUSINESS', 'Business', 'For a large fleet or several branches.', 1999, NULL, NULL, NULL, 15000, 2000, 1500, 60000, ARRAY['trust_network','own_domain','no_branding','hub','api_access','priority_support']::text[], true, 5, now())
ON CONFLICT ("key") DO UPDATE SET
  "name" = EXCLUDED."name", "description" = EXCLUDED."description", "priceMonthly" = EXCLUDED."priceMonthly",
  "maxCars" = EXCLUDED."maxCars", "maxStaff" = EXCLUDED."maxStaff", "maxBookingsPerMonth" = EXCLUDED."maxBookingsPerMonth",
  "maxEmails" = EXCLUDED."maxEmails", "maxWhatsapp" = EXCLUDED."maxWhatsapp", "maxAi" = EXCLUDED."maxAi", "maxStorageMb" = EXCLUDED."maxStorageMb",
  "features" = EXCLUDED."features", "isPublic" = EXCLUDED."isPublic", "sortOrder" = EXCLUDED."sortOrder", "updatedAt" = now();

ALTER TABLE "Subscription"
  ADD COLUMN "months" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "monthlyRate" DECIMAL(12,2),
  ADD COLUMN "cancelAtEnd" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "PlatformInvoice"
  ADD COLUMN "reference" TEXT,
  ADD COLUMN "planId" TEXT,
  ADD COLUMN "months" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "sentAt" TIMESTAMP(3),
  ADD COLUMN "proofPath" TEXT,
  ADD COLUMN "refusedNote" TEXT,
  ADD COLUMN "seller" JSONB,
  ADD COLUMN "buyer" JSONB;
CREATE UNIQUE INDEX "PlatformInvoice_reference_key" ON "PlatformInvoice"("reference");
ALTER TABLE "PlatformInvoice" ADD CONSTRAINT "PlatformInvoice_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- What the CarHub team decides: are the plans for sale, and where the money goes.
CREATE TABLE "PlatformSettings" (
  "id" TEXT NOT NULL DEFAULT 'main',
  "salesOpen" BOOLEAN NOT NULL DEFAULT false,
  "openedAt" TIMESTAMP(3),
  "trialDays" INTEGER NOT NULL DEFAULT 14,
  "bankHolder" TEXT,
  "bankName" TEXT,
  "bankRib" TEXT,
  "bankIban" TEXT,
  "bankSwift" TEXT,
  "companyName" TEXT,
  "companyAddress" TEXT,
  "companyIce" TEXT,
  "companyPhone" TEXT,
  "vatRate" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlatformSettings_pkey" PRIMARY KEY ("id")
);
INSERT INTO "PlatformSettings" ("id") VALUES ('main');

-- How much an agency used this month of what costs CarHub money.
CREATE TABLE "UsageMonth" (
  "agencyId" TEXT NOT NULL,
  "month" TEXT NOT NULL,
  "emails" INTEGER NOT NULL DEFAULT 0,
  "whatsapp" INTEGER NOT NULL DEFAULT 0,
  "ai" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "UsageMonth_pkey" PRIMARY KEY ("agencyId", "month"),
  CONSTRAINT "UsageMonth_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The name in <name>.carhub.codes that is known to open. Another name waits until it is ready too.
ALTER TABLE "Agency" ADD COLUMN "readySubdomain" TEXT;

CREATE TABLE "AgencyDomain" (
  "id" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  "domain" TEXT NOT NULL,
  "host" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'WAITING',
  "records" JSONB NOT NULL DEFAULT '[]',
  "checkedAt" TIMESTAMP(3),
  "activeAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgencyDomain_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AgencyDomain_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AgencyDomain_agencyId_key" ON "AgencyDomain"("agencyId");
CREATE UNIQUE INDEX "AgencyDomain_domain_key" ON "AgencyDomain"("domain");

-- Private tables: only the API reads them, never the Supabase Data API.
DO $$
DECLARE
  private_table text;
  client_role text;
BEGIN
  FOREACH private_table IN ARRAY ARRAY['PlatformSettings', 'UsageMonth', 'AgencyDomain']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', private_table);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', private_table);
    FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
    LOOP
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', private_table, client_role);
    END LOOP;
  END LOOP;
END $$;
