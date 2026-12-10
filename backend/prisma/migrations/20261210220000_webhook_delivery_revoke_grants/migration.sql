-- Remove default public grants on WebhookDelivery so anon/authenticated cannot
-- reach the outbox via the API. Defense in depth alongside the RLS default-deny
-- migration. The backend connects as the table owner / service_role, so revoking
-- these roles does not affect delivery.
REVOKE ALL ON TABLE "WebhookDelivery" FROM public;

-- Supabase-specific: also revoke the explicit anon/authenticated grants when
-- those roles exist (they do on Supabase, not on plain local Postgres).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "WebhookDelivery" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "WebhookDelivery" FROM authenticated;
  END IF;
END $$;