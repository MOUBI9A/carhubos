-- The public demo ("Try the demo"): a copy of the example agency, with its own ids, that anybody can look at.
-- Visitors can only read it (src/auth/demo.ts). Run it again whenever the example agency has better data:
-- the old copy goes away first. No real agency is ever read: the source must have "isDemo".
CREATE OR REPLACE FUNCTION pg_temp.no_phone(said text) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT regexp_replace(said, '(\+212 ?|\m0)[5-7] ?(?!000)[0-9]{3} ?([0-9]{2}) ?([0-9]{3})\M', '+2126000\2\3', 'g') $$;

DO $$
DECLARE
  source text := (SELECT id FROM "Agency" WHERE subdomain = 'carhub-demo' AND "isDemo" AND "deletedAt" IS NULL);
  demo text;
  item record;
  columns text;
  -- Parents before children. After "|": which rows belong to the example agency.
  plan text[] := ARRAY[
    'Agency|t.id = $1',
    'User|t."agencyId" = $1 AND t."closedAt" IS NULL AND t.role IN (''OWNER'',''MANAGER'',''AGENT'')',
    'AgencyMembership|t."agencyId" = $1 AND t."userId" IN (SELECT old FROM demo_ids)',
    'Subscription|t."agencyId" = $1',
    'Car|t."agencyId" = $1',
    'CarDocument|t."carId" IN (SELECT old FROM demo_ids)',
    'MaintenanceRecord|t."carId" IN (SELECT old FROM demo_ids)',
    'Customer|t."agencyId" = $1',
    'OldRental|t."agencyId" = $1',
    'Booking|t."agencyId" = $1',
    'Invoice|t."agencyId" = $1',
    'BookingExtra|t."agencyId" = $1',
    'Payment|t."invoiceId" IN (SELECT old FROM demo_ids)',
    'Contract|t."agencyId" = $1',
    'Expense|t."agencyId" = $1',
    'Accident|t."agencyId" = $1',
    'TrafficFine|t."agencyId" = $1',
    'Task|t."agencyId" = $1',
    'RefusalLog|t."agencyId" = $1',
    'Inspection|t."carId" IN (SELECT old FROM demo_ids) AND t."inspectorId" IN (SELECT old FROM demo_ids)',
    'DiagnosticVehicle|t."agencyId" = $1',
    'DiagnosticSession|t."agencyId" = $1 AND t."createdById" IN (SELECT old FROM demo_ids)',
    'WorkOrder|t."agencyId" = $1',
    'GuardianReport|t."agencyId" = $1',
    'GuardianEvidence|t."reportId" IN (SELECT old FROM demo_ids)',
    'GuardianFinding|t."reportId" IN (SELECT old FROM demo_ids)',
    'GuardianEvent|t."reportId" IN (SELECT old FROM demo_ids)',
    'WebRequest|t."agencyId" = $1',
    'ClientBill|t."agencyId" = $1 AND t."creditOfId" IS NULL',
    'ClientReview|t."agencyId" = $1 AND t.rating IS NOT NULL AND t."hiddenAt" IS NULL',
    'ExtensionRequest|t."bookingId" IN (SELECT old FROM demo_ids)',
    'AutomationRule|t."agencyId" = $1',
    'Notification|t."userId" IN (SELECT old FROM demo_ids)',
    'AuditLog|t."agencyId" = $1 AND t."actorId" IN (SELECT old FROM demo_ids)'
  ];
BEGIN
  IF source IS NULL THEN RAISE EXCEPTION 'The example agency is not here'; END IF;
  demo := overlay(overlay(md5(source || 'public-demo') placing '4' from 13) placing 'a' from 17)::uuid::text;

  CREATE TEMP TABLE demo_ids (old text PRIMARY KEY, new text NOT NULL) ON COMMIT DROP;

  -- The old copy goes away, children first. Everything of a copy has an id that comes from its source.
  FOR item IN SELECT split_part(p, '|', 1) AS name, split_part(p, '|', 2) AS rule FROM unnest(plan) p LOOP
    EXECUTE format('INSERT INTO demo_ids SELECT t.id, overlay(overlay(md5(t.id || ''public-demo'') placing ''4'' from 13) placing ''a'' from 17)::uuid::text FROM %I t WHERE %s ON CONFLICT DO NOTHING', item.name, item.rule) USING source;
  END LOOP;
  FOR item IN SELECT split_part(p, '|', 1) AS name FROM unnest(plan) WITH ORDINALITY x(p, n) WHERE split_part(p, '|', 1) <> 'Agency' ORDER BY n DESC LOOP
    EXECUTE format('DELETE FROM %I t WHERE t.id IN (SELECT new FROM demo_ids)', item.name);
  END LOOP;
  DELETE FROM "Booking" WHERE "agencyId" = demo;
  DELETE FROM "User" WHERE "agencyId" = demo;

  FOR item IN SELECT split_part(p, '|', 1) AS name, split_part(p, '|', 2) AS rule FROM unnest(plan) p LOOP
    -- The columns are read from the database, so a new column never breaks the copy.
    SELECT string_agg(format('%I', c.column_name), ', ' ORDER BY c.ordinal_position) INTO columns
      FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = item.name AND c.is_generated = 'NEVER';
    EXECUTE format($sql$
      INSERT INTO %1$I (%2$s)
      SELECT %2$s FROM (
        SELECT (jsonb_populate_record(NULL::%1$I, to_jsonb(t) || COALESCE((
          -- Every column that holds the id of something in the copy points to the copy.
          SELECT jsonb_object_agg(e.key, i.new) FROM jsonb_each_text(to_jsonb(t)) e JOIN demo_ids i ON i.old = e.value
        ), '{}'::jsonb) || (%3$s))).*
        FROM %1$I t WHERE %4$s
      ) copy
      ON CONFLICT (id) DO NOTHING
    $sql$, item.name, columns,
      CASE item.name
        WHEN 'Agency' THEN $f$ '{"name": "Demo Agency", "subdomain": "demo", "readySubdomain": null, "contactEmail": "demo@demo.carhub.codes", "businessPhone": null, "marketOn": false, "siteOn": true}'::jsonb $f$
        -- "!" is not a password that any text can match.
        WHEN 'User' THEN $f$ jsonb_build_object('email', lower(t.role) || '@demo.carhub.codes', 'password', '!', 'qrHash', null, 'renterIdentityId', null, 'twoStepOn', false, 'twoStepSecret', null, 'twoStepCodes', '[]'::jsonb) $f$
        -- An invented name is fine; an invented phone number can belong to somebody. All of them become +212 6000….
        WHEN 'Customer' THEN $f$ jsonb_build_object('userId', null, 'phone', pg_temp.no_phone(t.phone))$f$
        WHEN 'RefusalLog' THEN $f$ jsonb_build_object('customerPhone', pg_temp.no_phone(t."customerPhone")) $f$
        WHEN 'Booking' THEN $f$ jsonb_build_object('renterId', null) $f$
        WHEN 'CarDocument' THEN $f$ jsonb_build_object('vaultFileId', null) $f$
        WHEN 'Payment' THEN $f$ jsonb_build_object('verifiedById', (SELECT new FROM demo_ids WHERE old = t."verifiedById")) $f$
        WHEN 'Contract' THEN $f$ jsonb_build_object('token', null, 'tokenEnds', null, 'content', pg_temp.no_phone(t.content)) $f$
        WHEN 'WebRequest' THEN $f$ jsonb_build_object('userId', null, 'phone', pg_temp.no_phone(t.phone)) $f$
        -- The links of bills and reviews are secrets of the source: the copy gets its own.
        WHEN 'ClientBill' THEN $f$ jsonb_build_object('content', pg_temp.no_phone(t.content::text)::jsonb, 'token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) $f$
        WHEN 'ClientReview' THEN $f$ jsonb_build_object('token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) $f$
        -- The same photo file; "copy:" says that the copy may show it and never delete it.
        WHEN 'GuardianEvidence' THEN $f$ jsonb_build_object('storagePath', 'copy:' || t."storagePath") $f$
        WHEN 'AuditLog' THEN $f$ jsonb_build_object('ipAddress', null, 'beforeState', pg_temp.no_phone(t."beforeState"), 'afterState', pg_temp.no_phone(t."afterState")) $f$
        ELSE $f$ '{}'::jsonb $f$
      END, item.rule) USING source;
  END LOOP;

  -- The first run makes the agency; a later run keeps it, so its visits stay counted, and only brings it up to date.
  UPDATE "Agency" d SET "demoDay" = s."demoDay", tagline = s.tagline, about = s.about, prices = s.prices, "siteColor" = s."siteColor", "coverUrl" = s."coverUrl"
    FROM "Agency" s WHERE s.id = source AND d.id = demo;
END $$;
