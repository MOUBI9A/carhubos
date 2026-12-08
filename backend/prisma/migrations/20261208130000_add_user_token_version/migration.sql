-- P1-04 Slice 1 (design PR #60 §5.3 option A): token-version revocation.
-- Additive only: new NOT NULL column with DEFAULT 0 backfills every
-- existing user to tokenVersion 0, so pre-deploy tokens (no `tv` claim,
-- treated as 0 by the guard) remain valid until the first bump (e.g. logout).
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
