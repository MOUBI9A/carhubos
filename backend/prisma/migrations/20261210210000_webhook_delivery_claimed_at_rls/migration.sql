-- WebhookDelivery atomic-claim support + RLS (defense in depth).
-- claimedAt marks a row a sweep owns (status SENDING); a stale claim is reset
-- so a crashed sweep can't strand a delivery.
ALTER TABLE "WebhookDelivery" ADD COLUMN "claimedAt" TIMESTAMP(3);

-- Enable RLS with default-deny (no policies). The backend connects as the table
-- owner / bypassrls role and keeps working; anon/authenticated are blocked even
-- if Supabase's default public grants remain. Live grant verification is a
-- follow-up (P1-05 needs DB creds, currently unavailable).
ALTER TABLE "WebhookDelivery" ENABLE ROW LEVEL SECURITY;