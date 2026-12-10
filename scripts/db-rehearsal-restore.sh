#!/usr/bin/env bash
# P1-03 restore rehearsal: throwaway DOCKER Postgres container (isolated from the
# host — no local superuser exposed) + real schema (prisma migrate deploy) +
# fixtures + scripts/db-backup.sh -> scripts/db-restore.sh + integrity smoke.
# Never touches production. The container is removed on exit.
#
# Usage: bash scripts/db-rehearsal-restore.sh
# Requires: Docker, and the backend node_modules (for the local prisma CLI).
set -euo pipefail

CONTAINER="fider-rehearsal-$$"
PORT="${PORT:-55435}"
PGPW="$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c 32)"
export PGPASSWORD="$PGPW"
DB1_URL="postgresql://postgres:${PGPW}@127.0.0.1:${PORT}/carhub_src"
DB2_URL="postgresql://postgres:${PGPW}@127.0.0.1:${PORT}/carhub_dst"
BACKUP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/fider-backup-XXXXXX")"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export LC_ALL=C LANG=C

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$BACKUP_DIR" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "== [1/7] start throwaway Postgres container (isolated) =="
docker run -d --name "$CONTAINER" \
  --publish 127.0.0.1:${PORT}:5432 \
  -e POSTGRES_PASSWORD="$PGPW" \
  postgres:17-alpine >/dev/null
for _ in $(seq 1 40); do
  pg_isready -h 127.0.0.1 -p "$PORT" -U postgres >/dev/null 2>&1 && break
  sleep 1
done
pg_isready -h 127.0.0.1 -p "$PORT" -U postgres >/dev/null
psql -h 127.0.0.1 -p "$PORT" -U postgres -q -c "CREATE DATABASE carhub_src;"
psql -h 127.0.0.1 -p "$PORT" -U postgres -q -c "CREATE DATABASE carhub_dst;"
echo "   container ready on 127.0.0.1:${PORT} (src + dst created)"

echo "== [2/7] apply real schema (prisma migrate deploy) to src =="
( cd "$REPO_ROOT/backend" && DATABASE_URL="$DB1_URL" ./node_modules/.bin/prisma migrate deploy >/tmp/migrate.log 2>&1 ) \
  || { echo "MIGRATE FAILED"; tail -20 /tmp/migrate.log; exit 1; }
echo "   schema applied to carhub_src"

echo "== [3/7] insert fixture rows =="
psql "$DB1_URL" -q -c 'INSERT INTO "Agency"(id,name,"contactEmail","createdAt","updatedAt") VALUES ('"'"'ag1'"'"','"'"'Agency One'"'"','"'"'a1@example.com'"'"',now(),now()) ON CONFLICT DO NOTHING;'
psql "$DB1_URL" -q -c "INSERT INTO \"User\"(id,email,password,name,\"createdAt\",\"updatedAt\") VALUES ('u1','u1@example.com','pw','User One',now(),now()) ON CONFLICT DO NOTHING;"
echo "   fixtures inserted (Agency ag1, User u1)"

echo "== [4/7] backup src (scripts/db-backup.sh) =="
DATABASE_URL="$DB1_URL" BACKUP_DIR="$BACKUP_DIR" bash "$REPO_ROOT/scripts/db-backup.sh" | tail -1
DUMP=$(ls -t "$BACKUP_DIR"/fider_*.dump | head -1)
echo "   dump: $(basename "$DUMP") ($(du -h "$DUMP" | cut -f1))"

echo "== [5/7] restore dump into dst (scripts/db-restore.sh, ALLOW_DB_RESTORE=YES) =="
DATABASE_URL="$DB2_URL" ALLOW_DB_RESTORE=YES bash "$REPO_ROOT/scripts/db-restore.sh" "$DUMP" | tail -1

echo "== [6/7] rollback/forward-repair: destructive change on src, then restore the backup over it =="
psql "$DB1_URL" -q -c 'DELETE FROM "User" WHERE id='"'"'u1'"'"';'
U1_BAD=$(psql "$DB1_URL" -tAc "select count(*) from \"User\" where id='u1';")
echo "   destructive change applied: u1=$U1_BAD (expect 0)"
DATABASE_URL="$DB1_URL" ALLOW_DB_RESTORE=YES bash "$REPO_ROOT/scripts/db-restore.sh" "$DUMP" | tail -1
U1_RECOVERED=$(psql "$DB1_URL" -tAc "select count(*) from \"User\" where id='u1';")
AGENCY_RECOVERED=$(psql "$DB1_URL" -tAc "select count(*) from \"Agency\" where id='ag1';")
echo "   after restore: u1=$U1_RECOVERED ag1=$AGENCY_RECOVERED (expect 1/1)"

echo "== [7/7] integrity smoke on restored dst + src rollback recovery =="
TABLES=$(psql "$DB2_URL" -tAc "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE';")
RLS=$(psql "$DB2_URL" -tAc "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity;")
AGENCY=$(psql "$DB2_URL" -tAc "select count(*) from \"Agency\" where id='ag1';")
USER=$(psql "$DB2_URL" -tAc "select count(*) from \"User\" where id='u1';")
echo "   dst: tables=$TABLES rls=$RLS ag1=$AGENCY u1=$USER"
FAIL=0
[ "$TABLES" -gt 0 ] || { echo "   FAIL: no tables restored"; FAIL=1; }
[ "$AGENCY" = "1" ] || { echo "   FAIL: fixture agency missing (dst)"; FAIL=1; }
[ "$USER" = "1" ] || { echo "   FAIL: fixture user missing (dst)"; FAIL=1; }
[ "$RLS" -ge 11 ] || { echo "   FAIL: RLS tables < 11 after restore"; FAIL=1; }
[ "$U1_BAD" = "0" ] || { echo "   FAIL: destructive change not applied (setup)"; FAIL=1; }
[ "$U1_RECOVERED" = "1" ] || { echo "   FAIL: src not recovered (rollback failed)"; FAIL=1; }
[ "$AGENCY_RECOVERED" = "1" ] || { echo "   FAIL: src agency not recovered"; FAIL=1; }

echo "== result =="
if [ "$FAIL" = "0" ]; then echo "   PASS: restore + rollback/forward-repair complete, data + RLS intact"; else echo "   FAIL"; fi
exit "$FAIL"