-- The second lock (row level security) on every table that did not have it yet.
-- The API connects as the owner of the tables and is not affected. The Supabase Data API
-- (roles anon and authenticated) stays out, even if a right is ever given to it by mistake.
DO $$
DECLARE
  open_table record;
  client_role text;
BEGIN
  FOR open_table IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', open_table.tablename);
  END LOOP;
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM %I', client_role);
  END LOOP;
END $$;
