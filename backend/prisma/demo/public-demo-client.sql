-- The client of the public demo ("Try the demo", then "Client"): one invented person who sees their own rentals.
-- Run it after public-demo.sql, which makes the rentals again. Only the demo agency is touched.
DO $$
DECLARE
  demo text := (SELECT id FROM "Agency" WHERE subdomain = 'demo' AND "isDemo" AND "deletedAt" IS NULL);
  person text := overlay(overlay(md5('public-demo-client') placing '4' from 13) placing 'a' from 17)::uuid::text;
  who record;
BEGIN
  IF demo IS NULL THEN RAISE EXCEPTION 'The demo agency is not here'; END IF;

  -- Somebody with a car now, or one waiting, and old rentals behind them.
  SELECT c.id, c."firstName" || ' ' || c."lastName" AS name INTO who
    FROM "Customer" c JOIN "Booking" b ON b."customerId" = c.id
    WHERE c."agencyId" = demo AND b."agencyId" = demo
    GROUP BY c.id
    HAVING bool_or(b.status IN ('ACTIVE', 'APPROVED')) AND NOT bool_or(b.status = 'OVERDUE')
    ORDER BY bool_or(b.status = 'ACTIVE') DESC, bool_or(b.status = 'APPROVED') DESC, count(*) DESC, c.id LIMIT 1;
  IF who.id IS NULL THEN RAISE EXCEPTION 'No client with a rental in the demo'; END IF;

  -- "!" is not a password that any text can match, and the address has no mailbox.
  INSERT INTO "User" (id, email, password, name, role, "isVerified", "createdAt", "updatedAt")
    VALUES (person, 'client@demo.carhub.codes', '!', who.name, 'RENTER', true, now(), now())
    ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = 'RENTER', password = '!', "closedAt" = NULL, "agencyId" = NULL;
  SELECT id INTO person FROM "User" WHERE email = 'client@demo.carhub.codes';

  UPDATE "Booking" SET "renterId" = NULL WHERE "renterId" = person;
  UPDATE "Customer" SET "userId" = NULL WHERE "userId" = person;
  UPDATE "Customer" SET "userId" = person WHERE id = who.id;
  -- One car now, one that waits and four old ones: a normal client, not one with fifteen rentals.
  UPDATE "Booking" b SET "renterId" = person FROM (
    SELECT id, status, row_number() OVER (PARTITION BY status ORDER BY "startDate" DESC, id) AS n
      FROM "Booking" WHERE "customerId" = who.id AND status IN ('ACTIVE', 'APPROVED', 'COMPLETED')
  ) pick WHERE pick.id = b.id AND pick.n <= CASE pick.status WHEN 'COMPLETED' THEN 4 ELSE 1 END;
END $$;
