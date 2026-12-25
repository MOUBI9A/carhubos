-- Better prices, extra costs on the bill, kilometers and fuel, traffic fines.
ALTER TABLE "Agency" ADD COLUMN "prices" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "Booking"
  ADD COLUMN "kmOut" INTEGER,
  ADD COLUMN "kmIn" INTEGER,
  ADD COLUMN "fuelOut" INTEGER,
  ADD COLUMN "fuelIn" INTEGER,
  ADD COLUMN "leftAt" TIMESTAMP(3),
  ADD COLUMN "backAt" TIMESTAMP(3);

ALTER TABLE "Invoice" ADD COLUMN "label" TEXT;
ALTER TABLE "WebRequest" ADD COLUMN "extras" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- One line added to the bill of a rental: child seat, fuel, damage…
CREATE TABLE "BookingExtra" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "label" TEXT,
  "amount" DECIMAL(12,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT,
  "agencyId" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  CONSTRAINT "BookingExtra_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BookingExtra_invoiceId_key" ON "BookingExtra"("invoiceId");
CREATE INDEX "BookingExtra_bookingId_idx" ON "BookingExtra"("bookingId");
CREATE INDEX "BookingExtra_agencyId_idx" ON "BookingExtra"("agencyId");
ALTER TABLE "BookingExtra" ADD CONSTRAINT "BookingExtra_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingExtra" ADD CONSTRAINT "BookingExtra_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingExtra" ADD CONSTRAINT "BookingExtra_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A traffic fine that came for a car, and who had the car at that moment.
CREATE TABLE "TrafficFine" (
  "id" TEXT NOT NULL,
  "happenedAt" TIMESTAMP(3) NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'SPEED',
  "place" TEXT,
  "number" TEXT,
  "amount" DECIMAL(12,2) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT,
  "agencyId" TEXT NOT NULL,
  "carId" TEXT NOT NULL,
  "bookingId" TEXT,
  "extraId" TEXT,
  CONSTRAINT "TrafficFine_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TrafficFine_extraId_key" ON "TrafficFine"("extraId");
CREATE INDEX "TrafficFine_agencyId_status_idx" ON "TrafficFine"("agencyId", "status");
CREATE INDEX "TrafficFine_carId_idx" ON "TrafficFine"("carId");
CREATE INDEX "TrafficFine_bookingId_idx" ON "TrafficFine"("bookingId");
ALTER TABLE "TrafficFine" ADD CONSTRAINT "TrafficFine_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrafficFine" ADD CONSTRAINT "TrafficFine_carId_fkey" FOREIGN KEY ("carId") REFERENCES "Car"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrafficFine" ADD CONSTRAINT "TrafficFine_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TrafficFine" ADD CONSTRAINT "TrafficFine_extraId_fkey" FOREIGN KEY ("extraId") REFERENCES "BookingExtra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Private tables: only the API reads them, never the Supabase Data API.
DO $$
DECLARE
  feature_table text;
  client_role text;
BEGIN
  FOREACH feature_table IN ARRAY ARRAY['BookingExtra', 'TrafficFine']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', feature_table);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', feature_table);
    FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
    LOOP
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', feature_table, client_role);
    END LOOP;
  END LOOP;
END $$;
