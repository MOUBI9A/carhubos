# P1-05 Grants/RLS Posture Review — 2026-12-09

**Scope:** static review of the deployable schema (Prisma schema + migrations),
cross-checked against the P1-01 live provenance and a fresh migrate of the full
migration set. Read-only; no changes made.

**Schema totals (fresh `prisma migrate deploy` on an empty cluster):** 45 public
BASE TABLEs, 11 with RLS enabled, 34 without.

## Findings

**11 tables are locked down** (default-deny, no policies):

- 8 from migration `20261111190000_private_feature_tables_rls`:
  `EmailVerificationToken`, `DiagnosticVehicle`, `DiagnosticSession`,
  `WorkOrder`, `GuardianReport`, `GuardianEvidence`, `GuardianFinding`,
  `GuardianEvent`.
- 3 from later migrations: `CustomerInvite` (`20261208120000_add_customer_invite`),
  `MfaRecoveryCode` (`20261208150000_add_user_totp_mfa`),
  `GuardianUploadIntent` (`20261112100000_guardian_resumable_upload_intents`).
- For each: `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL PRIVILEGES ... FROM PUBLIC`,
  and `REVOKE ALL ... FROM anon` / `authenticated`.
- **No `CREATE POLICY`** exists anywhere in the migrations (0 occurrences) →
  all 11 are **default-deny** for any role that is not the owner / a privileged
  role. (`GuardianUploadIntent`'s migration notes client Data API roles must
  have neither grants nor a bypassing RLS policy.)

**Overall posture:** RLS enabled on **11 of 45** tables; the other **34** have no
RLS. P1-01's "8/33" was an earlier snapshot (33 tables / 8 RLS at that time);
three later migrations added RLS to `CustomerInvite`, `MfaRecoveryCode` and
`GuardianUploadIntent`. There are **zero grants** to `anon`/`authenticated` on
the exposed `public` schema.

## Important nuance (for the founder to confirm)

Table **owners bypass RLS by default** unless `FORCE ROW LEVEL SECURITY` is set.
If the application connects to these 11 tables as the **owner** (or a role that
bypasses RLS), RLS does not constrain the application — isolation for those
tables rests on **app-level scoping** plus the owner not being reachable by
untrusted roles. If DB-enforced isolation is required for these tables, the
options are: (a) confirm the app uses a **non-owner** role with explicit
`GRANT`s + policies, or (b) `ALTER TABLE ... FORCE ROW LEVEL SECURITY` and add
per-tenant policies. This is a design/role question, not a defect — but it is
the one thing to verify before relying on the DB layer for these tables.

The remaining 34 tables have no RLS; their tenant isolation is **app-enforced**
and covered by the negative authz/IDOR tests (PR #81, #83).

## Live re-verify status: BLOCKED (documented, not claimed)

A live re-query of `information_schema` / `role_table_grants` against production
Supabase could **not** be completed in this session: the commented pooler
password is rotated (authentication failed) and Vercel secrets are masked by the
sandbox. This is an explicit **blocker**, not evidence of live verification.

## To close P1-05 (grants/RLS leg)

1. Re-run the grants/RLS query against prod with a **current** connection (or via
   the Supabase dashboard / SQL editor) and confirm: 11/45 RLS, zero
   anon/authenticated grants, and the app-role vs owner/RLS-FORCE question above.
2. Founder review sign-off of this review + the controller coverage map.

Until both are done, P1-05 remains open (the negative-test coverage leg is
substantial; the grants/RLS leg and sign-offs are the outstanding items).