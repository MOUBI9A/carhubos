-- The guide of the first week, and the calendar link of an agency.
ALTER TABLE "Agency" ADD COLUMN "guideClosedAt" TIMESTAMP(3);
ALTER TABLE "Agency" ADD COLUMN "calendarToken" TEXT;
CREATE UNIQUE INDEX "Agency_calendarToken_key" ON "Agency"("calendarToken");

-- "Tell us what is hard": what a team member writes to the people of CarHub.
CREATE TABLE "Feedback" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "role" TEXT,
    "demo" BOOLEAN NOT NULL DEFAULT false,
    "userId" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "agencyId" TEXT,
    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Feedback_createdAt_idx" ON "Feedback"("createdAt");
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- How often a kind of page was opened on a day. Only numbers: no person, no agency, no device.
CREATE TABLE "PageOpen" (
    "day" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "opens" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "PageOpen_pkey" PRIMARY KEY ("day", "place")
);

-- Private tables: only the API reads them, never the Supabase Data API.
DO $$
DECLARE
  client_role text;
  new_table text;
BEGIN
  FOREACH new_table IN ARRAY ARRAY['Feedback', 'PageOpen'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', new_table);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', new_table);
    FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', new_table, client_role);
    END LOOP;
  END LOOP;
END $$;
