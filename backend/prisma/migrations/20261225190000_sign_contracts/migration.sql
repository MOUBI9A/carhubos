-- The client signs on the phone: at the desk, or at home with a private link.
ALTER TABLE "Contract"
  ADD COLUMN "token" TEXT,
  ADD COLUMN "tokenEnds" TIMESTAMP(3),
  ADD COLUMN "signerName" TEXT,
  ADD COLUMN "signedFrom" TEXT;
CREATE UNIQUE INDEX "Contract_token_key" ON "Contract"("token");

-- The rules printed on the contract; empty = the standard rules of CarHub.
ALTER TABLE "Agency" ADD COLUMN "contractTerms" TEXT;
