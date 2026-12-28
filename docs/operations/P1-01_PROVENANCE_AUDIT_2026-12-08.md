# P1-01 Production Provenance Audit — 2026-12-08 (read-only live evidence)

**Board task:** `P1-01` (Phase 1 — security, data and recovery). This record is
preparatory evidence gathered under the founder's 2026-12-08 direction to start
all unfinished work. It does **not** change any board status: P1-01 remains
`NOT_STARTED` until Phase 0 exits and acceptance is formally recorded.

**Method:** read-only Supabase connector queries (`SELECT` only, read-only
transactions) against project `carhubos` (`nsnashznakiofxopdsfg`, eu-west-1),
plus repo inspection at canonical `main` `a854a21` and read-only Azure/GitHub
metadata. No customer rows were exported; row counts below are catalog
estimates/scale aggregates only. No credentials are recorded here.

## Verified live 2026-12-08

| Area | Live result |
|---|---|
| Project | `carhubos`, eu-west-1 (West EU / Ireland), `ACTIVE_HEALTHY` (created 2026-07-24) |
| PostgreSQL | 17.6; database size 14 MB |
| Extensions | `pg_stat_statements` 1.11, `pgcrypto` 1.3, `plpgsql` 1.0, `supabase_vault` 0.3.1, `uuid-ossp` 1.1 |
| Public tables | 41 total (40 Prisma models + `_prisma_migrations`), 0 views in `public` |
| Scale | ~80 application rows total across all tables (largest: Car 13, User 11, AgencyMembership 9, Customer 7, Booking 6); total public-schema size 152 KB |
| Migrations applied | 21/21 finished, 0 rolled back; latest `20261111190000_private_feature_tables_rls` finished 2026-11-11 |
| Migration names vs repo | Identical to the 21 directories in `backend/prisma/migrations` at `a854a21` |
| RLS enabled (8) | `DiagnosticSession`, `DiagnosticVehicle`, `EmailVerificationToken`, `GuardianEvent`, `GuardianEvidence`, `GuardianFinding`, `GuardianReport`, `WorkOrder` |
| RLS disabled (33) | All other public tables including `_prisma_migrations` — matches blocker B-010 exactly |
| Grants to `anon` / `authenticated` / `PUBLIC` | **Zero** table grants in `public` (`information_schema.role_table_grants` aggregate empty) |
| Storage buckets | Single bucket `vault-files`, `public = false` (private) |

The RLS enablement set matches `backend/prisma/migrations/20261111190000_private_feature_tables_rls`
(which enables RLS and revokes PUBLIC/anon/authenticated on the same 8 tables),
and the 40-models-plus-migrations-table count reconciles the documented
41 public tables. B-010's containment statement (no direct anon/authenticated
Data API exposure proven) is consistent with the zero-grant live result.

## Still unverified (requires later, separately authorized work)

- Formal schema-drift diff: live column-level schema vs `backend/prisma/schema.prisma`
  (migration-name parity is strong evidence, not a column diff).
- Invalid-data risk checks (status/enum value domains, orphan references) — needs
  targeted aggregate queries designed in P1-01/P1-05, no raw exports.
- Deployed Vercel SHA vs canonical `main` page-for-page equivalence (last audited
  base in the topology doc predates `a854a21`).
- Backup/PITR posture and restore rehearsal — owned by P1-02/P1-03; not tested here.

## Corrections to earlier records

- Azure resource group `carhub-staging-dev` (northeurope) is **not empty**:
  `az resource list` on 2026-12-08 shows PostgreSQL Flexible Server
  `fider-staging-pg-dk-20261122` (Denmark East, PostgreSQL 17, Standard_B1ms
  Burstable, 32 GB storage, state Ready, created 2026-11-22). This supersedes
  the 2026-11-22/24 "zero child resources" notes. Keeping this server running
  consumes Azure for Students credit; keep-vs-stop is a founder budget decision
  (blocker B-003). No resource was modified by this audit.
- GitHub `main` protection re-verified live 2026-12-08 via API: strict mode with
  the five canonical contexts, enforce-admins on, force-push/deletion blocked,
  conversation resolution required, zero required approvals.

## Related blockers

B-002 (deeper schema/drift/scale audit — this doc is its first live installment),
B-003 (staging service/budget decision), B-009 (no production migration gate),
B-010 (RLS/grants — live state now verified; policy design remains P1-05),
B-011/#40 (GitHub Actions account block — unrelated to database state).
