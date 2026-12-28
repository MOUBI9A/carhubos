-- A second step at login: a code from an app on the phone.
ALTER TABLE "User"
  ADD COLUMN "twoStepOn" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "twoStepSecret" TEXT,
  ADD COLUMN "twoStepCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "twoStepLast" INTEGER,
  ADD COLUMN "twoStepFails" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "twoStepWait" TIMESTAMP(3);

-- Problems of the server and of the screens, one line per kind of problem.
CREATE TABLE "ErrorEvent" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'SERVER',
  "place" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "details" TEXT,
  "count" INTEGER NOT NULL DEFAULT 1,
  "firstAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "mailedAt" TIMESTAMP(3),
  "solvedAt" TIMESTAMP(3),
  CONSTRAINT "ErrorEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ErrorEvent_key_key" ON "ErrorEvent"("key");
CREATE INDEX "ErrorEvent_lastAt_idx" ON "ErrorEvent"("lastAt");

-- Private table: only the API reads it, never the Supabase Data API.
DO $$
DECLARE
  client_role text;
BEGIN
  ALTER TABLE public."ErrorEvent" ENABLE ROW LEVEL SECURITY;
  REVOKE ALL PRIVILEGES ON TABLE public."ErrorEvent" FROM PUBLIC;
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public."ErrorEvent" FROM %I', client_role);
  END LOOP;
END $$;
