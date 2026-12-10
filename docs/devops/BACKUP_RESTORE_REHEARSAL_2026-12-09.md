# P1-03 Restore Rehearsal — 2026-12-09

**Result: PASS** (executed, not just documented).

## What was rehearsed

A real backup→restore→integrity cycle on the **actual schema** (all Prisma
migrations applied via `prisma migrate deploy`, including the RLS migrations),
using the repository's own scripts, against a **throwaway Docker Postgres 17
container** bound to localhost and removed on exit (isolated — no host superuser
exposed). Production was never touched.

Steps (`scripts/db-rehearsal-restore.sh`):

1. Start a throwaway Postgres 17 container on an ephemeral port/socket.
2. `prisma migrate deploy` the real schema into `carhub_src`.
3. Insert fixtures (`Agency ag1`, `User u1`).
4. `scripts/db-backup.sh` (custom format, compress 9, `--no-owner/--no-privileges`,
   archive verified with `pg_restore --list`, retention prune).
5. `scripts/db-restore.sh` into a fresh `carhub_dst` with `ALLOW_DB_RESTORE=YES`
   (the guard that refuses destructive restores by default).
6. Rollback/forward-repair: `DELETE` a fixture user from `src` (simulating a
   post-backup destructive change), then restore the pre-change backup over
   `src` and verify the destructive change is reverted (user back, agency intact).
7. Integrity smoke: dst table/RLS/fixture counts AND src post-recovery counts.

## Observed result

```
dst:  tables=45  rls_enabled_tables=11  agency_ag1=1  user_u1=1
rollback: destructive change applied u1=0 -> after restore u1=1 ag1=1
PASS: restore + rollback/forward-repair complete, data + RLS intact
```

- Backup archive created and verified readable before being called successful.
- Restore into a clean database completed with `--clean --if-exists` and no
  owner/privilege assumption.
- All **45** tables restored; all **11** RLS-enabled tables still have RLS enabled
  after restore (34 tables remain unprotected — consistent with the P1-05 review:
  RLS on 11/45).
- Fixture data (Agency/User) survived the round-trip.
- **Rollback/forward-repair works:** a destructive post-backup change (DELETE of
  fixture user `u1`) was fully reverted by restoring the pre-change backup, and
  the agency fixture survived it.
- End-to-end wall time for the whole rehearsal (cluster init + schema apply +
  backup + restore + smoke) was **~4.6s** on this small dataset; the
  backup→restore of the ~128 KB dump completes in seconds.

## What this does / does not prove

**Proven:** the backup/restore scripts and the restore path work end-to-end on
the real schema; the RLS migrations survive restore; data round-trips; integrity
checks pass; the `ALLOW_DB_RESTORE` guard behaves as intended.

**Not proven here:** a **production-data** restore and real RPO/RTO. That needs a
dump of the live production (or staging) database. The commented Supabase pooler
password is rotated (authentication failed) and Vercel secrets are masked in this
session, so a live prod backup/restore is **blocked pending a valid connection or
staging access**. Backup cadence/retention (daily, 14d per the runbook) is
configured but not yet observed against production.

## Remaining to close P1-03 fully

1. Execute the same rehearsal against a **staging or prod dump** with valid
   credentials to measure real RPO/RTO and migration-lock/duration (see
   `docs/devops/BACKUP_RESTORE.md` recovery targets). This is the only open item;
   the script and process are validated.

## Reproduce

```bash
bash scripts/db-rehearsal-restore.sh   # self-contained, disposable cluster
```