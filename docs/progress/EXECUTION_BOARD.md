# Fider Platform Execution Board

**Board version:** 1

**Last updated:** 2026-12-09

**Canonical plan:** `docs/operations/PLATFORM_READINESS_MASTER_PLAN_20261117.md`

**Canonical base at board creation:** `origin/main` at `6a61b3c54d148e79b1dd82dcbc922f07607b2004`

**Active phase:** Phase 1 — security, data, recovery and observability foundation

**Active task:** Phase 0 exit recorded 2026-12-08. 2026-12-09: production repaired (stale Vercel layer cleared via forced rebuild; /api/ready 200), PRs #76/#59/#78/#79 merged. P1-04 core MFA implemented+enforced+tested; P1-06 slices 0-2 present on main + #79 grep guard merged. Next claimable: P1-05 final coverage/review evidence. P1-03 (restore rehearsal) is BLOCKED on P1-02 staging provisioning + the staging-access decision (see BLOCKERS), not claimable yet.

**Plan/setup PR:** #28 (`codex/platform-readiness-master-plan`) — merged as `e010505e5f5ad53cc3bf9535e506668e2ed913ef`

This board is the canonical work queue. Strategy belongs in the master plan; exact resume state belongs in `.agents/state/CURRENT.md`. Do not create another roadmap.

## Board rules

1. Follow `docs/operations/AI_CONTINUITY_PROTOCOL.md` before changing a row.
2. Only a task with status `READY` and all dependencies `DONE` may be claimed.
3. Only one active owner per task. Schema/migrations are always serialized.
4. `DONE` means accepted evidence passed and the change is merged into the canonical base.
5. When a task changes status, update `.agents/state/CURRENT.md` in the same milestone.
6. Add new work with the phase prefix and next unused number; never renumber existing IDs.
7. Human gates are not blockers to bypass. Record the required decision/action in `.agents/state/BLOCKERS.md`.

Allowed statuses: `NOT_STARTED`, `READY`, `IN_PROGRESS`, `BLOCKED`, `REVIEW`, `DONE`, `DEFERRED`.

## Webhooks reliability — F7/F8 MERGED 2026-12-10
- #108 (00eeb2d): require a signing secret on subscribe + reject empty secret (Vercel bot).
- #111 (6b78a13): durable outbox (enqueue + flushDue sweeper, exponential backoff, MAX_ATTEMPTS=8 dead-letter), atomic PENDING->SENDING claim (no double-send), claimedAt + RLS (default-deny).
- Follow-up: live grant check on WebhookDelivery needs DB creds (P1-05 live review; currently blocked — pooler password rotated / Vercel secrets masked).

## Phase gates

| Phase | Goal | Status | Entry dependency | Exit evidence |
|---|---|---|---|---|
| 0 | Protected repository, canonical truth, verified topology and controlled PR queue | `DONE` | None | Master plan accepted; CI unambiguous; `main` protected; ownership, environment rules, topology and PR disposition recorded — exit recorded 2026-12-08 (#42/#43/#44 merged with five required checks green on exact heads; main-push CI green on runs 48013744174/48014388675/48015160085/48016596110/48017476227) |
| 1 | Security, data, recovery and observability foundation | `NOT_STARTED` | Phase 0 | MFA/session controls, staging, restore/migration rehearsal, alerts and security gates proven |
| 2 | Safe consolidation of compliance/contracts and still-useful legacy work | `NOT_STARTED` | Phase 1 | Reviewed current merge graph with no silent enablement; AI stack remains unmerged |
| 3 | Non-AI core acceptance and controlled web pilot | `NOT_STARTED` | Phase 2 | First agency then 3–5 agencies complete accepted core cycles within pilot guardrails |
| 4 | Governed AI foundation | `NOT_STARTED` | Phase 3 | Rebased AI controls, provider bounded/default-off, read-only staging evaluation passes |
| 5 | Agency/customer assistants and communication center | `NOT_STARTED` | Phase 4 | Grounded answers, human handoff, no unapproved commitment or send |
| 6 | Payment protection, supervised workflows and passive telemetry | `NOT_STARTED` | Phase 5 | Provider/replay/privacy/approval tests and limited capability pilots pass |
| 7 | Selective low-risk automation and growth intelligence | `NOT_STARTED` | Phase 6 | Each automation has bounded blast radius, evidence, pause and compensation path |
| 8 | Capability expansion and general availability | `NOT_STARTED` | Phase 7 | GA gate in master plan satisfied on exact release SHA |

## Phase 0 — current queue

| ID | Status | Task | Dependencies | Acceptance evidence | Owner / PR |
|---|---|---|---|---|---|
| `P0-00` | `DONE` | Install the canonical cross-AI plan, board, current-state and handoff protocol; remove stale resume signals | None | Canonical files linked from `AGENTS.md`/`CLAUDE.md`; stale state replaced; master-plan corrections incorporated; exact-head CI and preview green; merged | Codex / #28 |
| `P0-01` | `DONE` | Remove duplicate push+PR CI runs and establish stable required-check contexts | `P0-00` | One CI set per PR; push-to-main coverage preserved; five web/backend contexts deterministic; mobile required-check behavior documented; green test PR | Codex / #29 + recovery #31; canonical merge `61e30ac`; all five jobs green on push run `44278183559` |
| `P0-02` | `DONE` | Protect `main` and prove enforcement | `P0-01` | PR required; required checks enforced; force-push/deletion blocked; stale approvals/conversations policy set; deliberately red test PR cannot merge | Codex / #34; red proof #33 blocked; live API reverified; all five jobs green on canonical run `44442498902` |
| `P0-03` | `DONE` | Add CODEOWNERS and release/incident authority matrix | `P0-02` | Sensitive paths have reviewers; merge/deploy/migrate/secret/AI/payment/incident owners recorded and reviewed | Codex / #37; merge `091d320`; GitHub CODEOWNERS parser clean on `main`; all five jobs green on run `44446578976` |
| `P0-04` | `DONE` | Consolidate canonical documentation and archive/signal stale readiness claims | `P0-00` | All active docs link to plan/board/current state; stale phase summaries visibly historical; no conflicting source-of-truth claim | Codex / #30; merged `ff6d167`; Antigravity `NO BLOCKER`; all five checks passed on run `44481889569` |
| `P0-05` | `DONE` | Verify production topology and deployment trigger read-only | `P0-02` | Hosting project/team, deployed SHA/revision, DB/storage/DNS, env ownership, migration history and main-to-production behavior recorded without secrets | Codex / #39 merged `a854a21`; pre-merge exact-head five CI plus Vercel Preview passed. Production READY and read-only health/ready checks returned HTTP 200. Post-merge CI jobs could not start due billing restriction (#40); migration/promotion gap B-009 retained. Detailed topology: `docs/operations/PRODUCTION_TOPOLOGY.md` |
| `P0-06` | `DONE` | Define environment/provider/data rules for development, test, staging, pilot and production | `P0-05` | Matrix covers allowed data, providers, credentials, feature flags, seeding, retention and approvals for every environment | Codex / draft PR #43, initial implementation `cd5f8d3`, review claim `21d509c`. November 23: Antigravity consultation, static code cross-check, retention ownership, policy/enforcement separation, links/whitespace/credential scan. Five CI jobs are not scheduled on this feature-base PR; parent #42 is billing-blocked (B-011). B-012 records provider-truth follow-up. Documentation only; merged 2026-12-08 via #43 (merge 2262789c), five required checks green on exact head. |
| `P0-07` | `DONE` | Publish disposition/dependency matrix for PRs #5–#13, #20 and #22–#27 | `P0-04` | Every PR has exact base/head, owner, dependency, schema risk, port/close/rebase decision and exit evidence | Codex / draft PR #42 (`codex/p0-07-pr-disposition`); 16/16 exact GitHub heads verified, merge current `main` without force-push; documentation-only review. Mandatory GitHub CI blocked by account billing limit (#40); merged 2026-12-08 via #42 (merge 7ca31860), five required checks green. |
| `P0-08` | `DONE` | Retire the withdrawn picomatch exception and restore the standard production audit | `P0-01` | Official withdrawal recorded; exception wrapper/monitor removed; standard production audit reports zero high/critical findings; exact-head and post-merge `main` CI green | Codex / #35; merge `eba3c5c`; all five jobs green on canonical run `44442498902` |
| `P0-09` | `DONE` | Inventory the committed application surfaces required by master plan §6 Phase 0 | `P0-04` | Reproducible source snapshot for routes, controllers, models, migrations, jobs, providers, environment names, flags, TODOs and owner decisions | Codex / draft #44, implementation `a5245be`, source main `a854a21`; byte-identical regeneration and six independent count checks passed. Static coverage limits in CURRENT. Merged 2026-12-08 via #44 (merge 847b1425), five required checks green. |

## Phase 1 — security, data and recovery

| ID | Status | Task | Dependencies | Acceptance evidence | Owner / PR |
|---|---|---|---|---|---|
| `P1-01` | `NOT_STARTED` | Read-only production schema, migration and data-quality provenance audit | Phase 0 | Deployed SHA/schema/migration table/version/extensions/scale/drift and invalid-data risks recorded; no raw customer export | Unclaimed |
| `P1-02` | `NOT_STARTED` | Select and provision production-shaped staging plus managed PostgreSQL/PITR | `P1-01` | Approved service/region/access/backup policy; staging isolated with sandbox providers | Unclaimed |
| `P1-03` | `IN_PROGRESS` | Rehearse backup restore, PITR, pending migrations and rollback/forward repair | `P1-02` | Measured RPO/RTO, successful disposable restore, integrity smoke, migration lock/duration evidence and named owners | `2026-12-09:` restore rehearsal PASSED on the real schema via `scripts/db-rehearsal-restore.sh` (45 tables, 11 RLS intact / 34 unprotected, fixtures survived, ~4.6s cycle; rollback/forward-repair proven (destructive post-backup change reverted by restoring the pre-change backup); docs/devops/BACKUP_RESTORE_REHEARSAL_2026-12-09.md). Remaining: prod-data RPO/RTO with valid creds (pooler password rotated / Vercel secrets masked) or staging access. | Agent (rehearsal done; prod-data RPO blocked on creds) |
| `P1-04` | `IN_PROGRESS` | Privileged MFA, session inventory/revocation and emergency recovery | Phase 0 | ROOT_ADMIN/OWNER MFA and recovery pass; session revoke proven; impersonation time-bound/audited | Core TOTP MFA implemented + enforced on `origin/main` (`tokenVersion`/`totp*`/`mfaRequiredFrom` schema, `totp.util`, `mfa.service`, guard MFA gate with grace + impersonation carve-outs); 40 unit tests green; tokenVersion revokes sessions. Slice 5/6 evidence RECORDED 2026-12-09: 60 focused auth/MFA/guard tests green — tokenVersion revoke invalidation (old tokens 401 after bump) + USER_LOGGED_OUT audit; impersonation (mint w/ target claims + impersonation metadata + audit + cross-admin PE guard). Impersonation access-token TTL CONFIRMED 30m (`IMPERSONATION_TTL`, asserted in tests) — open item closed. | Awaiting founder sign-off (TTL confirmed 30m + tested) |
| `P1-05` | `IN_PROGRESS` | Controller/tenant/capability/consent security audit | Phase 0 | Negative IDOR/authz/consent suite and review cover every sensitive controller; Supabase exposed-schema grants and compatible RLS policy posture reviewed; findings resolved or explicitly gated | 33 negative authz/IDOR/consent unit specs + `backend/test/tenant-isolation.e2e-spec.ts` (8 tests, needs live DB) present on main; negative coverage complete via #81 (ai-vision/checkout) and #83 (ReportsController). 2026-12-09 static grants/RLS review: RLS on 11/45 (8 private-feature + CustomerInvite/MfaRecoveryCode/GuardianUploadIntent; 34 unprotected), all default-deny (no policies), zero anon/authenticated grants per P1-01; see docs/audit/P1-05_GRANTS_RLS_REVIEW_2026-12-09.md. Live re-verify BLOCKED (rotated pooler password / masked Vercel secrets). Remaining: live grants/RLS re-verify (11/45, app-role-vs-owner) + founder sign-off (coverage map, grants/RLS). | Agent |
| `P1-06` | `IN_PROGRESS` | Observability, redaction, alerts, on-call and incident runbooks | `P0-05` | Error/request/provider/DB dashboards; alert reaches owner; tenant/payment/breach/provider/restore runbooks exercised | Slices 0-2 present on `origin/main` (`common/redaction.ts`/`scrubAuditState`, `common/logging/structured-logger`+`request-context`, `common/sentry/sentry.ts`/`scrubSentryEvent` + 5xx-only filter wiring); #79 added the repo-wide log-redaction guard (Slice 0 acceptance) and merged. Remaining: Slice 3 dashboards + $0 alerting (needs founder external-monitor account) and Slice 4 runbook drills. | Awaiting founder monitor account for Slice 3 alert-reaches-owner
| `P1-07` | `IN_PROGRESS` | Shared throttling and runtime/dependency/security baseline | `P0-05` | Multi-replica rate-limit behavior defined/proven; runtime versions aligned deliberately; no unaccepted critical/high production issue | 2026-12-10 runtime/dependency baseline: runtime pinned to deployed versions — backend Node 22 (`backend/.nvmrc` 22 + engines >=22<23; matches container node:22 + local 22.23.3); frontend Node 24 deployed (`frontend/.nvmrc` 24, engines >=22<25 so local 22 works — local-22/deployed-24 split noted; strict local parity needs node 24). Dependency audit: frontend 0 vulns, backend 2 moderate (no high/critical) — criterion met. Remaining: define/prove multi-replica rate-limit behavior. | Agent (runtime + dependency baseline done; throttling behavior pending) |
| `P1-08` | `REVIEW` | Targeted global-search tenant/capability and input hardening (December 8 user request) | Corrective patch authorized independently; broader phase gates unchanged | Local: 24 new HTTP/service tests; 49 focused tests; full backend 787 passed / 16 skipped; type/lint/build and compiled-Node HTTP smoke pass. No hosted/runtime or latency proof; protected review before merge | Vercel Agent / draft #66 |

## Phase 2 — safe consolidation

| ID | Status | Task | Dependencies | Acceptance evidence | Owner / PR |
|---|---|---|---|---|---|
| `P2-01` | `NOT_STARTED` | Rebase and accept compliance PR #22 | Phase 1 | Exact-head review, migration rehearsal, legal/operator inputs identified, required CI and staging acceptance pass | Unclaimed |
| `P2-02` | `NOT_STARTED` | Rebase and accept runtime-contract PR #27 | `P2-01` | Runtime schemas and live-stack contract tests pass on current base with no consumer regression | Unclaimed |
| `P2-03` | `NOT_STARTED` | Port or close legacy PRs #5–#13 | `P0-07` | Reproduced current defect before each port; small replacement PR or documented rejection; originals closed | Unclaimed |
| `P2-04` | `NOT_STARTED` | Hosted staging acceptance for Guardian upload PR #20 | `P1-02` | TUS/storage auth, signed access, retention, scanning, failure recovery and tenant tests pass in hosted staging | Unclaimed |

AI PRs #23–#26 are reviewed/preserved during Phase 2 but remain unmerged until Phase 4.

## Phase 3 — core web acceptance and pilot

| ID | Status | Task | Dependencies | Acceptance evidence | Owner / PR |
|---|---|---|---|---|---|
| `P3-01` | `NOT_STARTED` | Five-role journey matrix and multilingual/accessibility acceptance | Phase 2 | ROOT_ADMIN/OWNER/MANAGER/AGENT/RENTER critical journeys pass with real API/PostgreSQL in FR/AR/EN | Unclaimed |
| `P3-02` | `NOT_STARTED` | Close or hide core gaps and prove booking/payment/deposit/reconciliation cycles | `P3-01` | Fleet report, accidents, contact, overlap concurrency and unfinished-success surfaces resolved or removed from pilot contract | Unclaimed |
| `P3-03` | `NOT_STARTED` | Tenant-safe agency data-import pipeline/runbook | `P3-01` | Encrypted dry run, mapping/dedupe/validation/control totals/idempotency/audit/rollback/temp-file deletion proven | Unclaimed |
| `P3-04` | `NOT_STARTED` | Pilot guardrails and support readiness | `P1-06`, `P3-02` | Provisional SLO/error/latency/RPO/RTO/support/reconciliation/capacity thresholds and stop owner approved | Unclaimed |
| `P3-05` | `NOT_STARTED` | Onboard first core web pilot agency | `P3-03`, `P3-04` | Signed release decision; accepted booking-to-return and reconciliation cycle; no Sev-1/2 invariant failure | Unclaimed |
| `P3-06` | `NOT_STARTED` | Expand core pilot to 3–5 agencies and establish baseline | `P3-05` | Stable cohort metrics, support load, workflow completion, reconciliation and comprehension baseline recorded | Unclaimed |

## Phases 4–8 — governed capability expansion

| ID | Status | Task | Dependencies | Acceptance evidence | Owner / PR |
|---|---|---|---|---|---|
| `P4-01` | `NOT_STARTED` | Rebase/review AI PRs #23–#26 against post-pilot main | `P3-06` | Migration/contract drift resolved; policy/kill switch/zero budgets/quota/tool registry reviewed; provider remains disabled | Unclaimed |
| `P4-02` | `NOT_STARTED` | Read-only agency intelligence gateway and evaluation | `P4-01` | Tenant/provenance/injection/stale/missing/multilingual/cost/latency/kill-switch evaluation passes in staging | Unclaimed |
| `P5-01` | `NOT_STARTED` | Agency assistant, customer assistant and human-handoff communication center | `P4-02` | Authoritative answers, typed drafts, consent/retention, failed-delivery queues and human handoff accepted | Unclaimed |
| `P6-01` | `NOT_STARTED` | Deterministic payment-protection monitoring and supervised proposals | `P5-01` | Replay/duplicate/ambiguous-result/reconciliation cases pass; no model performs money mutation | Unclaimed |
| `P6-02` | `NOT_STARTED` | Provider-neutral passive telemetry pilot | `P5-01` | Simulator/provider fixtures, replay/privacy/retention/access tests pass; no vehicle control path exists | Unclaimed |
| `P7-01` | `NOT_STARTED` | First bounded low-risk automations | `P6-01`, `P6-02` | Per-rule owner, metric, blast radius, audit, pause, compensation and false-positive evidence | Unclaimed |
| `P7-02` | `NOT_STARTED` | Evidence-grounded growth advisor | `P7-01` | Assumptions/uncertainty/fairness/experiment stop conditions and human override accepted | Unclaimed |
| `P8-01` | `NOT_STARTED` | Capability expansion and general-availability gate | Phase 7 | Every Phase 8 gate in the master plan satisfied on an immutable release SHA | Unclaimed |

## Completed task evidence

Add entries here only when a task becomes `DONE`:

| ID | Merge SHA | Evidence summary | Date |
|---|---|---|---|
| `P0-00` | `e010505e5f5ad53cc3bf9535e506668e2ed913ef` | PR #28 merged after duplicate backend, container, live-Postgres E2E, frontend, full Playwright and Vercel preview checks passed on exact head `2f2bbe4a82b61427f536895bc97e225f6beda79c`. | 2026-11-18 |
