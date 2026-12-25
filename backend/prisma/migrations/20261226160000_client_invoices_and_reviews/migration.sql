-- Invoices that an agency gives to its clients: one unbroken line of numbers for each agency and year.
CREATE TABLE "ClientBill" (
  "id" TEXT NOT NULL,
  "year" INTEGER NOT NULL,
  "seq" INTEGER NOT NULL,
  "number" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'INVOICE',
  "content" JSONB NOT NULL,
  "total" DECIMAL(12,2) NOT NULL,
  "token" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT,
  "creditOfId" TEXT,
  "bookingId" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  CONSTRAINT "ClientBill_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClientBill_creditOfId_fkey" FOREIGN KEY ("creditOfId") REFERENCES "ClientBill"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
  CONSTRAINT "ClientBill_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
  CONSTRAINT "ClientBill_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ClientBill_token_key" ON "ClientBill"("token");
CREATE UNIQUE INDEX "ClientBill_creditOfId_key" ON "ClientBill"("creditOfId");
CREATE UNIQUE INDEX "ClientBill_agencyId_year_seq_key" ON "ClientBill"("agencyId", "year", "seq");
CREATE INDEX "ClientBill_agencyId_issuedAt_idx" ON "ClientBill"("agencyId", "issuedAt");
CREATE INDEX "ClientBill_bookingId_idx" ON "ClientBill"("bookingId");

ALTER TABLE "Agency" ADD COLUMN "vatRate" INTEGER NOT NULL DEFAULT 20;
ALTER TABLE "Agency" ADD COLUMN "billLine" TEXT;
ALTER TABLE "Agency" ADD COLUMN "billStart" INTEGER NOT NULL DEFAULT 1;

-- Only the server reads this table; the public keys of Supabase see nothing of it.
ALTER TABLE "ClientBill" ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE client_role text;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public."ClientBill" FROM %I', client_role);
  END LOOP;
END $$;

-- Connected tools: the owner sees if the last message arrived.
ALTER TABLE "WebhookSubscription" ADD COLUMN "lastAt" TIMESTAMP(3);
ALTER TABLE "WebhookSubscription" ADD COLUMN "lastAnswer" INTEGER;

-- What clients say after a rental. One for each booking, only from a private link.
CREATE TABLE "ClientReview" (
  "id" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "rating" INTEGER,
  "comment" TEXT,
  "name" TEXT,
  "answeredAt" TIMESTAMP(3),
  "reply" TEXT,
  "repliedAt" TIMESTAMP(3),
  "hiddenAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "bookingId" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  CONSTRAINT "ClientReview_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClientReview_rating_check" CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5),
  CONSTRAINT "ClientReview_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ClientReview_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ClientReview_token_key" ON "ClientReview"("token");
CREATE UNIQUE INDEX "ClientReview_bookingId_key" ON "ClientReview"("bookingId");
CREATE INDEX "ClientReview_agencyId_answeredAt_idx" ON "ClientReview"("agencyId", "answeredAt");
ALTER TABLE "ClientReview" ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE client_role text;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public."ClientReview" FROM %I', client_role);
  END LOOP;
END $$;
