#!/usr/bin/env node
/**
 * Puts a night copy back into an empty CarHub database.
 *
 *   node scripts/restore-backup.mjs carhub-2026-12-25.jsonl.gz > restore.sql
 *   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f restore.sql
 *
 * First make the empty tables with the migrations (the copy says the last one it knows).
 * Everything goes in or nothing does. It stops when the database already has users.
 */
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';

const file = process.argv[2];
if (!file) {
  console.error('Which copy? node scripts/restore-backup.mjs carhub-2026-12-25.jsonl.gz > restore.sql');
  process.exit(1);
}
const id = (name) => `"${name.replace(/"/g, '""')}"`;
const quote = (text) => {
  let tag;
  do tag = `$r${randomBytes(4).toString('hex')}$`;
  while (text.includes(tag));
  return tag + text + tag;
};
const out = (text) => process.stdout.write(`${text}\n`);

let table = null;
let rows = [];
let columns = '';
const counts = {};
function flush() {
  if (!rows.length) return;
  out(`INSERT INTO ${id(table)} (${columns}) SELECT ${columns} FROM json_populate_recordset(NULL::${id(table)}, ${quote(`[${rows.join(',')}]`)});`);
  counts[table] = (counts[table] ?? 0) + rows.length;
  rows = [];
}

let head = null;
for await (const line of createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity })) {
  if (!line) continue;
  if (!head) {
    head = JSON.parse(line);
    if (head.carhub !== 1) throw new Error('This is not a CarHub copy.');
    out(`-- CarHub copy of ${head.at}, last migration ${head.migration}\nBEGIN;`);
    out(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM "User") THEN RAISE EXCEPTION 'This database is not empty. Nothing was changed.'; END IF; END $$;`);
    // The links between tables wait outside, then come back and check every row.
    out(`CREATE TEMP TABLE links ON COMMIT DROP AS SELECT conrelid::regclass::text AS t, conname::text AS c, pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace;`);
    out(`DO $$ DECLARE l record; BEGIN FOR l IN SELECT * FROM links LOOP EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', l.t, l.c); END LOOP; END $$;`);
    // The migrations already write some rows (the plans); the copy has its own.
    out(`DO $$ DECLARE t text; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' LOOP EXECUTE format('DELETE FROM %I', t); END LOOP; END $$;`);
    continue;
  }
  const { t, r } = JSON.parse(line);
  const names = Object.keys(r).map(id).join(', ');
  if (t !== table || names !== columns || rows.length >= 200) {
    flush();
    table = t;
    columns = names;
  }
  // The text itself, not what JSON.parse made of it: big numbers keep all their digits.
  rows.push(line.slice(line.indexOf(',"r":') + 5, -1));
}
flush();
out(`DO $$ DECLARE l record; BEGIN FOR l IN SELECT * FROM links LOOP EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', l.t, l.c, l.d); END LOOP; END $$;`);
out('COMMIT;');
console.error(`${Object.values(counts).reduce((a, b) => a + b, 0)} rows in ${Object.keys(counts).length} tables, copy of ${head.at}`);
