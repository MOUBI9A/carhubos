# Next Engineering Priorities

The task order is `docs/progress/EXECUTION_BOARD.md`; this is a near-term handoff only.

## 1. Phase 1 claim order

- P1-01 live remainder: formal column-drift diff (live schema vs `backend/prisma/schema.prisma`) and invalid-data aggregate checks. Metadata audit already merged (#45): 41 tables, RLS 8-on/33-off live-verified, zero anon/authenticated grants, 21/21 migrations. Read-only; no row export.
- P1-02 staging: Azure PG `fider-staging-pg-dk-20261122` exists (PG17, Ready, public access disabled, 7-day backups). Founder access-architecture decision gates app connectivity; Supabase staging slot needs a quota decision. No paid provisioning without verified allowance.
- P1-03 restore/migration rehearsal on staging once P1-02 lands.
- Implemented ahead of formal claims (board rows unchanged until acceptance evidence completes): P1-04 Slice 1 token-version (#63), P1-05 gates (#46/#47/#50/#66), P1-06 Slice 0 redaction (#64) + Slice 1 structured logging (#65), P1-07 stage validation (#54, rollout pending: `DEPLOY_STAGE` already set on Vercel production/preview 2026-12-08).

## 2. Founder decisions (see docs/operations/PENDING_FOUNDER_INPUTS.md)

- Azure budget alert amount (optional); staging network design (B-003).
- Real PR #22: wiki keep/drop decision + counsel-approved legal text/revision; then push dry-run merge 906578f as the real branch (migration rehearsal already passed locally, 23/23).
- Rate-tier pricing model for PR #9 (classes, seasonal/duration rules).
- Legal/operator inputs (B-004), provider contracts + keys (B-005), pilot agency + support owner (B-006). Secrets go in a local file outside the repo, never in chat.
- MFA factor choices (PR #60 section 7) before P1-04 Slice 2; error-tracker choice (Sentry free vs GlitchTip) before P1-06 Slice 2.

## 3. Deferred by board

- PR #59 Guardian uploads: hosted staging acceptance (nonprod Supabase project, real TUS/CORS/playback) + antivirus/codec scanning decision before merge; original PR #20 closes when #59 lands.
- PR #27 retargets onto main after real #22 merges (dry-run already proved delta clean).
- AI PRs #23–#26 stay unmerged until Phase 4. AI, live payments, telematics vehicle control and real agency import stay deferred until their independently accepted gates.
- Issue #17 (Vercel container exits) stays open: capture logs within retention on next recurrence per PR #61 runbook RB-4.
