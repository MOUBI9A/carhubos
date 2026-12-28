-- "Loyalty and offers" in the public demo: birthdays, levels, gifts, one offer and a history of contacts. All invented.
-- Run it after public-demo-client.sql. Only the demo agency is touched, and it can run again.
DO $$
DECLARE
  demo text := (SELECT id FROM "Agency" WHERE subdomain = 'demo' AND "isDemo" AND "deletedAt" IS NULL);
  today date := (now() AT TIME ZONE 'Africa/Casablanca')::date;
  offer text;
  who record;
BEGIN
  IF demo IS NULL THEN RAISE EXCEPTION 'The demo agency is not here'; END IF;
  DELETE FROM "ClientContact" WHERE "agencyId" = demo;
  DELETE FROM "ClientGift" WHERE "agencyId" = demo;
  DELETE FROM "Campaign" WHERE "agencyId" = demo;

  UPDATE "Agency" SET care = '{"auto":{"CHECK_IN":true,"BIRTHDAY":true,"SPECIAL_DAY":true,"COME_BACK":true,"LEVEL":true},"birthdayOff":10,"comeBackDays":90,"comeBackOff":10,"giftDays":30,"days":["NEW_YEAR","EID_FITR","EID_ADHA"],"ownDays":[],"loyalty":true,"levels":[{"rentals":3,"off":5},{"rentals":6,"off":10},{"rentals":12,"off":15}]}'::jsonb WHERE id = demo;

  -- Birthdays spread over the year, some of them in the next days; two of three people said yes.
  UPDATE "Customer" c SET
      "birthDate" = CASE WHEN n % 4 = 0 THEN today + (n % 13)::int - ((25 + n % 30) || ' years')::interval ELSE date '1975-03-08' + ((n * 397) % 9000)::int END,
      "offersOk" = CASE n % 6 WHEN 0 THEN NULL WHEN 5 THEN false ELSE true END,
      "offersAt" = now() - interval '40 days', "offersBy" = CASE WHEN n % 2 = 0 THEN 'CLIENT' ELSE 'DESK' END
    FROM (SELECT id, row_number() OVER (ORDER BY "createdAt", id) AS n FROM "Customer" WHERE "agencyId" = demo) x WHERE x.id = c.id;

  INSERT INTO "Campaign" (id, "agencyId", text, percent, until, "group", "createdAt")
    VALUES (gen_random_uuid()::text, demo, 'Partez en week-end : les petites voitures coûtent moins cher du vendredi au lundi.', 10, today + 20, 'ALL', now() - interval '6 days') RETURNING id INTO offer;
  INSERT INTO "ClientContact" (id, "agencyId", "customerId", kind, channel, state, "campaignId", "doneAt", "createdAt")
    SELECT gen_random_uuid()::text, demo, id, 'OFFER', CASE WHEN email IS NULL THEN 'WHATSAPP' ELSE 'EMAIL' END, 'DONE', offer, now() - interval '6 days', now() - interval '6 days'
      FROM "Customer" WHERE "agencyId" = demo AND "offersOk" AND status = 'ACTIVE';

  -- A few calls and notes, so the page of a client shows a story.
  FOR who IN SELECT c.id, row_number() OVER (ORDER BY count(b.id) DESC, c.id) AS n FROM "Customer" c JOIN "Booking" b ON b."customerId" = c.id WHERE c."agencyId" = demo AND c.status = 'ACTIVE' GROUP BY c.id LIMIT 12 LOOP
    INSERT INTO "ClientContact" (id, "agencyId", "customerId", kind, channel, state, text, "doneAt", "createdAt") VALUES
      (gen_random_uuid()::text, demo, who.id, CASE WHEN who.n % 2 = 0 THEN 'CALL' ELSE 'NOTE' END, CASE WHEN who.n % 2 = 0 THEN 'CALL' ELSE 'NOTE' END, 'DONE',
       (ARRAY['Revient en juillet avec la famille, veut une grande voiture.', 'Très content de la voiture. Demande un siège enfant la prochaine fois.', 'Préfère prendre la voiture à l’aéroport.', 'Voyage souvent pour le travail, paie par virement.'])[1 + who.n % 4],
       now() - (who.n * 3 || ' days')::interval, now() - (who.n * 3 || ' days')::interval);
  END LOOP;
  INSERT INTO "ClientGift" (id, "agencyId", "customerId", percent, why, until, "createdAt")
    SELECT gen_random_uuid()::text, demo, id, 10, 'BIRTHDAY', today + 25, now() - interval '5 days' FROM "Customer" WHERE "agencyId" = demo AND "userId" IS NOT NULL LIMIT 1;

  -- Messages that wait for a press on "WhatsApp".
  INSERT INTO "ClientContact" (id, "agencyId", "customerId", kind, channel, state, key, "bookingId", ends, "createdAt")
    SELECT gen_random_uuid()::text, demo, b."customerId", 'CHECK_IN', 'WHATSAPP', 'WAITING', 'check:' || b.id, b.id, now() + interval '400 days', now()
      FROM "Booking" b JOIN "Customer" c ON c.id = b."customerId" WHERE b."agencyId" = demo AND b.status = 'ACTIVE' AND c.status = 'ACTIVE' ORDER BY b."startDate" DESC LIMIT 2;
  INSERT INTO "ClientContact" (id, "agencyId", "customerId", kind, channel, state, key, ends, "createdAt")
    SELECT gen_random_uuid()::text, demo, id, 'BIRTHDAY', 'WHATSAPP', 'WAITING', 'birthday:' || id || ':demo', now() + interval '400 days', now()
      FROM "Customer" WHERE "agencyId" = demo AND "offersOk" AND status = 'ACTIVE' AND "userId" IS NULL ORDER BY id LIMIT 1;
END $$;
