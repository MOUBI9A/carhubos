# Current Operational State

## December 9, 2026 — production repaired; PR queue merged; P1-06 Slice 0 guard closed

- **Production repaired.** After the #59 merge, login 500'd with `User.tokenVersion does not exist` — a stale Vercel build layer (source has 0 `tokenVersion` refs; the merge was clean). `vercel deploy --prod --force` cleared it: `/api/ready` → 200 (`fider-api`, `database: reachable`), `/` → 200 → `/landing`, login → 401 (auth working).
- **Merged 2026-12-09:** #76 (Vercel Speed Insights), #59 (Guardian resumable `/upload/resumable/sign` + ClamAV host-port no longer published; merge `09acb3f`), #78 (BotID OIDC token + fail-open; BotID re-enabled and smoke-verified 403-not-500), #79 (repo-wide log-redaction guard — closes P1-06 Slice 0's last explicit acceptance criterion). PR #79 needed the two Vercel agent-review findings actually fixed (per-interpolation redaction, case-insensitive camelCase leaf matching) before it would merge.
- **P1-04 (MFA) verified already implemented + enforced** on `origin/main` (schema `tokenVersion`/`totp*`/`mfaRequiredFrom`, `totp.util`, `mfa.service`, guard MFA gate with grace + impersonation carve-outs; 40 unit tests green). Not re-implemented.
- **P1-06 verified present on `origin/main`:** Slice 0 redaction (`common/redaction.ts`, `scrubAuditState`), Slice 1 structured logging (`common/logging/structured-logger`, `request-context`), Slice 2 Sentry (`common/sentry/sentry.ts`, `scrubSentryEvent`, 5xx-only filter wiring). Founder decisions already recorded: tracker=Sentry. Only the repo-level grep guard was missing → #79.
- **P1-05:** 33 negative authz/IDOR/consent unit specs + 8 test `tenant-isolation.e2e-spec.ts` (e2e needs a live DB, separate config). P1-03: `docs/devops/BACKUP_RESTORE.md` + `scripts/db-backup.sh` / `db-restore.sh` (with `ALLOW_DB_RESTORE` guard) exist, but **no executed rehearsal** (RPO/RTO measured, disposable restore, integrity smoke) — and it is BLOCKED on P1-02 staging provisioning + the staging-access decision, not claimable yet. P1-02 staging exists (Azure `fider-staging-pg-dk-20261122`).
- Board rows P1-04/P1-05/P1-06 refreshed to IN_PROGRESS with evidence + remaining acceptance (see EXECUTION_BOARD.md); P1-03 is BLOCKED on P1-02 + staging-access decision. Do not re-open #59/#76/#78/#79 work.
- **2026-12-09 (continued):** #81/#83 (P1-05 cross-tenant negative tests: ai-vision/checkout/ReportsController) and #84 (P1-03 restore rehearsal PASS on the real schema — Docker PG17, hardened against Vercel security findings; P1-05 grants/RLS review corrected to 11/45) merged. P1-04 slice 5/6 evidence recorded (60 green auth/MFA/guard tests: tokenVersion revoke invalidation + USER_LOGGED_OUT audit; impersonation mint+audit+cross-admin PE guard). Remaining: P1-03 prod-data RPO/RTO (needs valid creds/staging), P1-05 live grants/RLS re-verify + founder sign-off, P1-04 impersonation access-token TTL confirmation.

## December 8, 2026 — merge queue landed; Phase 0 exit recorded

- 23 PRs merged 2026-12-08: #62 (ws audit) first, then queue #45/#55/#60/#61/#46/#47/#50/#54/#42/#43/#48/#49/#51/#56/#53/#52/#58, plus manual #63/#64/#65/#44/#66. #57 conflict resolved combining pagination + server status. All required checks green on exact heads; main-push CI green on completed runs since acc4192f. Production /health + /ready returned HTTP 200 after the queue.
- Issue #40 billing restriction cleared by account owner (Actions executing again); ws production-audit failure fixed by #62 (ws 8.23.1). B-011 resolution path complete; B-009 (no migration/promotion gate) remains open by design.
- Founder-directed Phase 1 prep merged ahead of formal claims: P1-04 Slice 1 token-version (#63), P1-06 Slice 0 redaction (#64) + Slice 1 structured logging (#65), P1-07 stage validation (#54), P1-08 search hardening (#66), P1-01 live metadata audit (#45). Board rows P1-04..P1-07 remain NOT_STARTED until full acceptance evidence passes.
- Next claimable (dependencies DONE): P1-01 live remainder (formal column-drift diff + invalid-data aggregate checks), P1-04 (factor decisions pending, PR #60 section 7), P1-05 (negative-test execution), P1-06 slices 2+ (tracker/alarm decisions pending, PR #61), P1-07 remainder (multi-replica throttling proof). P1-02/P1-03 wait on P1-01 + staging access decision: Azure PG `fider-staging-pg-dk-20261122` exists (PG17, Ready, public access disabled, 7-day backups).
- Open PRs remaining by design: #59 (hosted staging acceptance), #22 (wiki + counsel legal text), #27 (stacked on #22), #23-#26 (Phase 4 AI), #20 (original of #59), #9 (pricing decision). Superseded sources #5/#6/#7/#8/#10/#11/#12/#13 closed with replacement pointers.

## December 8, 2026 — P1-08 targeted search correction (REVIEW)

- User requested bug, security and performance improvements. Verified project repository `MOUBI9A/carhubos`, clean `main` at `acc4192fbef14e226339111121064cb4435959bd`; earlier November snapshot below is historical, not current Git state. Reviewed 21 open PRs and search-path history; no dedicated search fix was open. Logging PRs #64/#65 are separate and unchanged.
- Scoped branch `agent/search-tenant-hardening`, draft PR #66. Coordination claim published separately before task edits. This is a targeted corrective patch, not completion or bypass of the broader Phase 0/1 acceptance gates.
- Reproduced missing search capabilities and missing agency context with synthetic Nest HTTP tests and a Prisma-like mock that omits undefined tenant filters. Initial 20-case suite: 15 failed / 5 passed before fix (including new validation expectations). No production data queried; real exposure is not established by this local reproduction.
- Search now requires `fleet.view`, `customer.view`, `booking.view` via the existing membership-scoped guard. Missing agency context is rejected by the service even for platform callers. Root capability bypass remains usable only with explicit agency context. Partial-capability staff get 403 for this combined endpoint; their permitted domain endpoints are unchanged.
- Query DTO rejects repeated/non-string, over-200-character and unknown query fields with 400. Existing `{cars, customers, bookings, total}` shape, prefix matching and five-row-per-domain caps remain unchanged. Invalid/unauthorized requests execute no business-data queries. This bounds wasted work; no measured latency improvement is claimed.
- Changed runtime paths: `backend/src/common/search/search.controller.ts`, `search.service.ts`, new `search-query.dto.ts`; regression coverage: new `search.security.spec.ts`. No schemas, migrations, dependencies, environment settings, providers, money or consent behavior changed.
- Local evidence: Prisma generation; focused Jest 3 suites / 49 tests (24 new search cases); full backend Jest 78 passed suites, 3 skipped suites, 787 passed tests / 16 skipped; `tsc --noEmit`, `eslint .`, targeted search lint and `npm run build` passed. Existing PDF test initially failed because Chromium was absent; installing the pinned Puppeteer browser resolved it without source changes. No tests weakened or newly skipped.
- Compiled Node HTTP smoke with synthetic auth and mocked Prisma passed: scoped search 200, repeated query 400, unscoped root search 403; rejected requests leave business-query count unchanged. Review checked related data fields, root bypass, membership scope and production ValidationPipe parity.
- Not proved: hosted preview/backend execution, real PostgreSQL behavior, browser UI, representative load/latency, or a full-platform security audit. Production unchanged. Required remote checks and owner review remain separate acceptance gates; do not merge automatically.
- Rollback: reviewed code revert (no DB changes); reverting reopens the search flaw, so disabling the affected surface is safer containment if required. Next action: review PR #66 and exact-head CI, then obtain release-owner approval before production-affecting merge. Coordination release is a separate commit in the PR history.

## Historical November handoff

**Last verified:** 2026-11-24 for Git, required checks and read-only Actions budget UI; code/policy review remains November 23; hosting, cost and local QA observations remain dated November 22.

**Canonical plan:** `docs/operations/PLATFORM_READINESS_MASTER_PLAN_20261117.md`
**Canonical task board:** `docs/progress/EXECUTION_BOARD.md`
**Working branch:** `codex/p0-09-source-inventory` (draft [PR #44](https://github.com/MOUBI9A/carhubos/pull/44), retargeted to `main` after #43 merged).
**Active task:** P0-09 in REVIEW. P0-06 (#43) and P0-07 (#42) merged 2026-12-08.

## P0-09 handoff

The master plan already required a source inventory at the Phase 0 exit. The board now tracks it separately from the PR disposition inventory. Source main is `a854a21d6970a0dd2c6c3abb3c21d945d8ed2b83`. Claim `a9caf32`, implementation `a5245be`. See `docs/operations/SOURCE_INVENTORY.md` and `scripts/source-inventory.py`. Board, CURRENT, NEXT and COORDINATION carry the handoff.

Local verification reproduced the report byte for byte and resolved the referenced source paths against the pinned tree. Independent Git queries confirmed 52 web pages, 42 controller declarations, 206 HTTP methods, four scheduled methods, 40 Prisma models and 21 SQL migrations. The 206 HTTP method/path combinations are unique in the snapshot. Antigravity reviewed the validation approach and flagged its limits: literal scans can miss dynamic registrations or share blind spots with grep. Runtime access, deployment state and provider activation require separate tests. The change affects repository documentation and a local reporting utility only. Revert the scoped change through review to roll back.

## Release order

#42 and #43 merged 2026-12-08 after the B-011/#40 billing restriction cleared (Actions running; ws production-audit failure fixed by #62). #44 retargeted to `main` for protected review. Recheck the inventory if application sources move (snapshot pinned to `a854a21`). Preserve the zero paid-overage limit.

## Latest accepted and pending work

- P0-04 PR #30 merged as `ff6d167`; five canonical checks passed.
- P0-05 PR #39 merged with founder approval as `a854a21`. Vercel production is READY on this exact SHA and live health/readiness returned HTTP 200. Canonical topology document: `docs/operations/PRODUCTION_TOPOLOGY.md`.
- P0-07 completed a read-only 16-PR disposition inventory on draft [PR #42](https://github.com/MOUBI9A/carhubos/pull/42); implementation/merge is still protected REVIEW due GitHub account billing/limit blocker #40. Its coordination claim was released separately as `10eb837`.
- P0-06 was separately claimed in the `COORDINATION.md` + execution-board commit `0ebace0`. The accepted implementation scope is documentation/coordination only. `docs/operations/ENVIRONMENT_PROVIDER_DATA_MATRIX.md` defines the six environment boundaries, provider/secret/data, seed/retention and release gates.
- No source code, schema, migration, cloud secrets, production settings, customer rows, payment provider or Vercel aliases were changed by P0-06.

## Verified environment and cost constraints

- GitHub PR #42 head `10eb8377ce46cf831b30948c660684eb41f71bed` has five failed jobs in run `45011531906`. Its annotation, re-read November 23, reports account payment/spending-limit failure before execution (#40 / B-011). PR #43 has no five-job CI run because its base is a feature branch and the workflow filters PRs to `main`; Vercel success is not required CI. No bypass or paid spending is permitted.
- Azure for Students is **Enabled**; actual month-to-date Azure cost was approximately USD 3.83 from existing unrelated resources (not remaining student credit). Dedicated Azure resource group `carhub-staging-dev` in `northeurope` has **no billable child resources**, and unrelated Creator OS VM remains untouched.
- Supabase attempted to create `carhubos-staging` after a `$0/month` quote but provider rejected it on the owner's **2-free-project** limit. No staging Supabase project/database/storage exists. Existing CarHub production and Influence Factory projects were unchanged.
- Synthetic **local-only** exact-release tests at `a854a21`: full pinned Chromium Playwright 45/45, backend live-DB 17/17, backend unit 656 passed (16 skipped), frontend 55 passed; both production-style builds, type/lint and PostgreSQL 17 fresh migration/restore passed. Not hosted Preview runtime, real storage, production PITR or pilot acceptance.
- Production `main` automatically deploys; no production migration or promotion gate (B-009). Online payment and AI Vision remain disabled by verified production configuration. Do not publish legal claims, activate live providers or import customers.

## P0-06 handoff

The proposed policy is in draft [PR #43](https://github.com/MOUBI9A/carhubos/pull/43), deliberately targeting `codex/p0-07-pr-disposition` until parent PR #42 merges. Initial implementation `cd5f8d353a9ee4037ea722e02b805d0220f50f8e` and prior claim release `286985521f212626ef38578b75b631a2a5b10361` were already present when this session resumed. Review corrections were claimed and pushed separately as `21d509c`; do not duplicate the initial implementation.

November 23 review added:

- Actual provider enforcement versus proposed policy, including Resend credential-triggered activation, explicit AI simulation override, generic WhatsApp mock success and the unimplemented CMI adapter. B-012 assigns the WhatsApp acceptance gap to existing `P3-02` work, with configuration/redaction follow-ups in `P1-07`/`P1-06`.
- Synthetic-data cleanup ownership, proposed expiry limits and exception evidence; real-data legal retention and backup deletion remain unapproved under B-004.
- Exact stacked-PR CI scheduling and B-011; retarget/rerun steps preserve all protected gates. Stale topology and claim-release instructions corrected.
- Touched files only: matrix, execution board, CURRENT, NEXT, BLOCKERS and COORDINATION. No functions/classes, runtime files, secrets, schemas, data, hosted settings or user screenshots changed.

Independent consultation: Antigravity `gemini-3.8-flash-low`, plan mode, received only the policy and bounded nonsecret code facts; returned six findings. CI scheduling, retention distinction, provider overrides and unprovisioned-stage clarity were incorporated. Its suggestion to call branch protection inoperative was rejected: the gate still blocks acceptance; compute cannot start. Existing 7-day CI artifact retention is a verified workflow setting, not an invented legal period.

Verification: local documentation links, code-source references, whitespace and credential-pattern scan; no application tests rerun for documentation-only changes. Historical synthetic QA above is not a new run or evidence for unimplemented controls. Protected remote CI, hosted staging, provider execution and production recovery remain unproved. Rollback is a reviewed documentation revert. Final review/release commits are recorded in the PR history; verify its current head before accepting.

## Prior P0-06 release evidence

November 24 release-blocker refresh (claim `653d282`): canonical main remains `a854a21`; #42 remains at `10eb837` with the same pre-start failures and no later run. All five required contexts remain enforced for administrators. #43 Vercel status passed on `124b674`; this does not supply its unscheduled GitHub jobs. Signed-in account UI reports Actions `Usage blocked` at zero paid budget even though some included compute remains. B-011 now records this discrepancy and the CLI billing-permission limitation. No paid budget, account permission, production setting or provider was changed; no new test run or merge was attempted.

The next external action is account-owner resolution of included Actions access, using GitHub billing support if necessary while retaining zero paid overages. Do not equate the displayed budget block with proven exhaustion or a confirmed failed payment. Further release retries need evidence that the account restriction has cleared. This documentation refresh was checked with `git diff --check` and staged-file inspection; application tests are unchanged.

1. Leave P0-06 PR #43 in protected REVIEW until PR #42 merges and the five exact-head required jobs run successfully. Retarget #43 to `main` only when its parent is safely accepted.
2. Read COORDINATION for current ownership: its separate release commit is authoritative; do not repeat a released claim. Use `git worktree list` and the remote PR head to locate the correct branch.
3. Do not create staged paid services until Azure remaining credit/expiration and verified free-tier eligibility are known. Do not bypass GitHub checks while billing is blocked.
4. Later Phase 1 starts with P1-01 read-only provenance, then P1-02 hosted staging and P1-03 recovery rehearsal. No agency import until those gates pass.

The canonical board and master plan, not this file, define completion. No P0-06 claim is `DONE` before the required protected evidence and merge into main.

## 2026-12-10 — fresh codex review closure (read-only re-review of main b012b37)

Eight new findings confirmed in source and fixed on dedicated branches. All local-green (tsc clean + targeted suites green); PRs open, NOT merged — merges need founder authorization (B-009 makes any runtime/schema merge a production deploy).

- #1 deposit RETURN/CLAIM race → `fix/booking-return-claim-race` → **PR #104** (conditional depositStatus guard; CLAIM mirror pattern).
- #2 duplicate late fee under concurrent completion → `fix/duplicate-late-fee` → **PR #105** (conditional status transition; winner charges, loser returns without charging).
- #3 overlapping bookings under concurrency → `fix/overlapping-bookings` → **PR #106** (per-car `pg_advisory_xact_lock` + in-tx recheck in create/approve; permanent fix = DB exclusion constraint, needs schema → B-009).
- #4 checkout open redirect → `fix/checkout-open-redirect` → **PR #107** (redirect URLs origin-checked to app origin + CHECKOUT_ALLOWED_REDIRECT_ORIGINS; relative dev URLs resolved).
- #5 money as JS floats → `fix/expenses-decimal` → **PR #109** (expenses.getSummary + analytics forecast accumulate in Prisma.Decimal; 0.10+0.20==0.30 regression test).
- #6 blacklist foreign bookingId → `fix/trust-booking-id` → **PR #110** (bookingId verified to caller's agency before write; foreign → 404).
- #7 webhook without signing secret → `fix/webhook-secret-required` → **PR #108** (secret required on SubscribeWebhookDto; subscribe is create-only).
- #8 failed webhook deliveries dropped → **DEFERRED**: needs a durable outbox / persistent delivery+retry (schema/queue), a production-migration change → B-009 human gate. Current fire-and-forget still loses events on transient failure.

Merge note: #105 (F2) and #106 (F3) both edit `bookings.service.ts` updateStatus tx and the spec `makeTx` harness; when merging both, combine the harness mocks (`$executeRaw` + `updateMany`/`findUniqueOrThrow`) and the two tx edits (advisory lock + conditional status update) — complementary, not duplicative. The advisory lock (#106) is app-level; the permanent DB exclusion constraint for overlap is a schema change (B-009).
