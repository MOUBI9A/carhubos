# P1-05 Grants/RLS Posture Review — 2026-12-09

**Scope:** static review of the deployable schema (Prisma schema + migrations)
for the Supabase exposed-schema grants and RLS policy posture, cross-checked
against the P1-01 live provenance. Read-only; no changes made.

## Findings

**8 "private feature" tables are locked down** (migration
`20261111190000_private_feature_tables_rls`):

- `EmailVerificationToken`, `DiagnosticVehicle`, `DiagnosticSession`,
  `WorkOrder`, `GuardianReport`, `GuardianEvidence`, `GuardianFinding`,
  `GuardianEvent`.
- For each: `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL PRIVILEGES ... FROM PUBLIC`,
  and `REVOKE ALL ... FROM anon` / `authenticated`.
- **No `CREATE POLICY`** exists in the schema → these tables are **default-deny**
  for any role that is not the owner / a privileged role.

**Overall posture matches P1-01 provenance:** RLS enabled on **8 of 33** tables
(consistent with "RLS 8/33"), and **zero grants** to `anon`/`authenticated` on
the exposed `public` schema.

## Important nuance (for the founder to confirm)

Table **owners bypass RLS by default** unless `FORCE ROW LEVEL SECURITY` is set.
If the application connects to these 8 tables as the **owner** (or a role that
bypasses RLS), RLS does not constrain the application — isolation for those
tables rests on **app-level scoping** plus the owner not being reachable by
untrusted roles. If DB-enforced isolation is required for these tables, the
options are: (a) confirm the app uses a **non-owner** role with explicit
`GRANT`s + policies, or (b) `ALTER TABLE ... FORCE ROW LEVEL SECURITY` and add
per-tenant policies. This is a design/role question, not a defect — but it is
the one thing to verify before relying on the DB layer for these tables.

The remaining schema tables have no RLS (consistent with 8/33); their tenant
isolation is **app-enforced** and covered by the negative authz/IDOR tests
(PR #81, #83).

## Live re-verify status: BLOCKED (documented, not claimed)

A live re-query of `information_schema` / `role_table_grants` against production
Supabase could **not** be completed in this session: the commented pooler
password is rotated (authentication failed) and Vercel secrets are masked by the
sandbox. This is an explicit **blocker**, not evidence of live verification.

## To close P1-05 (grants/RLS leg)

1. Re-run the grants/RLS query against prod with a **current** connection (or via
   the Supabase dashboard / SQL editor) and confirm: 8/33 RLS, zero
   anon/authenticated grants, and the app-role vs owner/RLS-FORCE question above.
2. Founder review sign-off of this review + the controller coverage map.

Until both are done, P1-05 remains open (the negative-test coverage leg is
substantial; the grants/RLS leg and sign-offs are the outstanding items).