#!/usr/bin/env bash
# P1-03 restore rehearsal: throwaway Postgres cluster + real schema (prisma
# migrate deploy) + fixtures + scripts/db-backup.sh -> scripts/db-restore.sh
# + integrity smoke (table/RLS counts, fixture rows). Never touches production:
# everything lives in a temporary cluster that is stopped and deleted at the end.
#
# Usage: bash scripts/db-rehearsal-restore.sh
# Requires: postgres client/server binaries (initdb, pg_ctl, pg_dump, pg_restore,
# createdb, psql) and the backend node_modules (for the local prisma CLI).
set -euo pipefail

SCRATCH="${SCRATCH:-${TMPDIR:-/tmp}/pgtest}"
PGPORT="${PGPORT:-55432}"
PGDATA="$SCRATCH/pgdata"
SOCKET="$SCRATCH/socket"
BACKUP_DIR="$SCRATCH/backups"
PGUSER=postgres
# Random per-run superuser password (never a default); cluster is localhost-only
# and disposable. Keeps the rehearsal from exposing a passwordless/weak superuser.
PGPW="$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c 32)"
DB1_URL="postgresql://${PGUSER}:${PGPW}@127.0.0.1:$PGPORT/carhub_src"
DB2_URL="postgresql://${PGUSER}:${PGPW}@127.0.0.1:$PGPORT/carhub_dst"
export PGPASSWORD="$PGPW"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export LC_ALL=C LANG=C

cleanup() {
  pg_ctl -D "$PGDATA" stop -m fast >/dev/null 2>&1 || true
  rm -f "$SCRATCH/.pgpw"
}
trap cleanup EXIT

echo "== [1/7] init throwaway cluster =="
rm -rf "$SCRATCH"; mkdir -p "$PGDATA" "$SOCKET" "$BACKUP_DIR"
umask 077; printf '%s' "$PGPW" > "$SCRATCH/.pgpw"
initdb -D "$PGDATA" -U "$PGUSER" --auth=scram-sha-256 --pwfile="$SCRATCH/.pgpw" >/dev/null
pg_ctl -D "$PGDATA" -o "-p $PGPORT -k $SOCKET -c listen_addresses=127.0.0.1" -l "$SCRATCH/pg.log" start >/dev/null
sleep 2
createdb -h 127.0.0.1 -p "$PGPORT" -U postgres carhub_src
createdb -h 127.0.0.1 -p "$PGPORT" -U postgres carhub_dst
echo "   cluster up on :$PGPORT (src + dst databases)"

echo "== [2/7] apply real schema (prisma migrate deploy) to src =="
( cd "$REPO_ROOT/backend" && DATABASE_URL="$DB1_URL" ./node_modules/.bin/prisma migrate deploy >/tmp/migrate.log 2>&1 ) \
  || { echo "MIGRATE FAILED"; tail -20 /tmp/migrate.log; exit 1; }
echo "   schema applied to carhub_src"

echo "== [3/7] insert fixture rows =="
psql "$DB1_URL" -q -c 'INSERT INTO "Agency"(id,name,"contactEmail","createdAt","updatedAt") VALUES ('"'"'ag1'"'"','"'"'Agency One'"'"','"'"'a1@example.com'"'"',now(),now()) ON CONFLICT DO NOTHING;'
psql "$DB1_URL" -q -c "INSERT INTO \"User\"(id,email,password,name,\"createdAt\",\"updatedAt\") VALUES ('u1','u1@example.com','pw','User One',now(),now()) ON CONFLICT DO NOTHING;"
echo "   fixtures inserted (Agency ag1, User u1)"

echo "== [4/7] backup src (scripts/db-backup.sh) =="
DATABASE_URL="$DB1_URL" BACKUP_DIR="$BACKUP_DIR" bash "$REPO_ROOT/scripts/db-backup.sh" | tail -2
DUMP=$(ls -t "$BACKUP_DIR"/fider_*.dump | head -1)
echo "   dump: $(basename "$DUMP") ($(du -h "$DUMP" | cut -f1))"

echo "== [5/7] restore dump into dst (scripts/db-restore.sh, ALLOW_DB_RESTORE=YES) =="
DATABASE_URL="$DB2_URL" ALLOW_DB_RESTORE=YES bash "$REPO_ROOT/scripts/db-restore.sh" "$DUMP" | tail -2

echo "== [6/7] integrity smoke on restored DB =="
TABLES=$(psql "$DB2_URL" -tAc "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE';")
RLS=$(psql "$DB2_URL" -tAc "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity;")
AGENCY=$(psql "$DB2_URL" -tAc "select count(*) from \"Agency\" where id='ag1';")
USER=$(psql "$DB2_URL" -tAc "select count(*) from \"User\" where id='u1';")
echo "   tables=$TABLES  rls_enabled_tables=$RLS  agency_ag1=$AGENCY  user_u1=$USER"
FAIL=0
[ "$TABLES" -gt 0 ] || { echo "   FAIL: no tables restored"; FAIL=1; }
[ "$AGENCY" = "1" ] || { echo "   FAIL: fixture agency missing"; FAIL=1; }
[ "$USER" = "1" ] || { echo "   FAIL: fixture user missing"; FAIL=1; }
[ "$RLS" -ge 8 ] || { echo "   FAIL: RLS tables < 8 after restore"; FAIL=1; }

echo "== [7/7] result =="
if [ "$FAIL" = "0" ]; then echo "   PASS: restore complete, data + RLS intact"; else echo "   FAIL"; fi
exit "$FAIL"