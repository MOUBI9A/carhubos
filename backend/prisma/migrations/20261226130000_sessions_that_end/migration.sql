-- "tokenVersion" has the same name and meaning as in the December work on main (20261208130000).
-- Tokens made before today carry no number and count as 0, so nobody is logged out by this change.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3);
-- What the CarHub team does outside of any agency is written down too.
ALTER TABLE "AuditLog" ALTER COLUMN "agencyId" DROP NOT NULL;
