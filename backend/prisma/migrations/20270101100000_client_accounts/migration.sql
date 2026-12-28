-- What a client writes one time in their account, so the next rental is fast. Only the person sees it;
-- an agency gets it when it says yes to a request of this person.
CREATE TABLE IF NOT EXISTS "ClientProfile" (
    "userId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "identityType" TEXT NOT NULL DEFAULT 'CIN',
    "identityNumber" TEXT,
    "licenceNumber" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClientProfile_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "ClientProfile" ADD CONSTRAINT "ClientProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Private table: only the API reads it, never the Supabase Data API.
DO $$
DECLARE client_role text;
BEGIN
  ALTER TABLE public."ClientProfile" ENABLE ROW LEVEL SECURITY;
  REVOKE ALL PRIVILEGES ON TABLE public."ClientProfile" FROM PUBLIC;
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public."ClientProfile" FROM %I', client_role);
  END LOOP;
END $$;
