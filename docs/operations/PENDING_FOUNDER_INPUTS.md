# Pending Founder Inputs — Register Extracted From PR #10

**Source:** PR #10 `docs: founder setup console — every pending input in one page`
(single file `docs/setup-console.html`, Aug 2026 snapshot, still OPEN and
MERGEABLE at extraction time).
**Extracted:** 2026-12-08, against canonical `main` `a854a21`.
**Disposition of PR #10:** close as superseded once this register merges. The
HTML console itself is a stale-risk standalone artifact (embedded fonts, Aug
2026 local `.env` presence claims, PRs #5–#9 merge order) and must not merge.

**Why this file exists:** `main` had no pending-inputs / setup register in
`docs/operations/` (only topology, branch protection, CI governance, authority
and continuity docs). This extraction is that register's first version. It is
not a duplicate of `docs/operations/PRODUCTION_TOPOLOGY.md` (verified live
topology, no per-input founder action list) and not a duplicate of the
environment/provider/data matrix proposed in PR #43
(`docs/operations/ENVIRONMENT_PROVIDER_DATA_MATRIX.md` on branch
`codex/p0-06-environment-rules`, not yet on `main`): that matrix is target
policy per environment; this file is the per-input action register.

## How to count this document

- Every slot and question in PR #10 gets one row and one verdict:
  `STILL-PENDING`, `SATISFIED`, or `STALE-DROPPED`.
- 38 PR #10 rows in total: 18 backend env, 4 root env, 1 frontend env,
  3 off-repo clicks, 3 in-app items, 9 decisions.
- Result: **14 SATISFIED, 12 STILL-PENDING, 12 STALE-DROPPED.**
- PR #10 deliberately repeats some underlying actions in two places (the
  decision question and the slot/click it fills). Those pairs are both listed
  for traceability and cross-referenced; the number of *unique* underlying
  actions is therefore smaller than 38.
- `SATISFIED` means no founder input is needed to keep today's verified safe
  production state. A disabled-by-design provider (for example payments) is
  `STILL-PENDING` until the founder enables it under its own gate, even though
  the safe disabled configuration itself is in place.
- Only variable *names* are recorded anywhere in this register. No secret
  values, no local-file presence claims from Aug 2026 are carried forward as
  current evidence.

Evidence key: [Production topology](PRODUCTION_TOPOLOGY.md) ·
[Branch protection](BRANCH_PROTECTION.md) ·
[CI governance](CI_GOVERNANCE.md) ·
[Authority matrix](AUTHORITY_MATRIX.md) · backend example names in
[`backend/.env.example`](../../backend/.env.example) (names only) ·
[Execution board](../progress/EXECUTION_BOARD.md). The PR #43 environment
matrix and the 2026-12-08 P1-01 provenance audit (PR #45) are cited by PR URL
because neither file is on `main` yet; relative links there would not resolve.

## Backend environment slots (PR #10: 18)

| ID | Input | Verdict | Evidence |
|---|---|---|---|
| BE-01 | `CREDENTIALS_ENCRYPTION_KEY` | STALE-DROPPED | Not in `main`'s [`backend/.env.example`](../../backend/.env.example) and no consumer in `main` code. Exists only on unmerged PR #8 (`feat-telematics-gps`). Revives only if PR #8 is ported (board `P2-03`). |
| BE-02 | `JWT_SECRET` | SATISFIED | Name present in Vercel Production variables; values never read — [Production topology](PRODUCTION_TOPOLOGY.md) § Environment ownership. |
| BE-03 | `IDENTITY_PEPPER` | SATISFIED | Same Production variable list as BE-02 — [Production topology](PRODUCTION_TOPOLOGY.md). |
| BE-04 | `DATABASE_URL` | SATISFIED | Production name present (topology doc); production DB is Supabase `carhubos`, `ACTIVE_HEALTHY`, PostgreSQL 17 — [Production topology](PRODUCTION_TOPOLOGY.md). A *distinct staging* value remains pending under blocker B-003 (see blocker map). |
| BE-05 | `PUBLIC_APP_URL` | SATISFIED | Production name present (topology doc); production domain `carhub.codes` / `www.carhub.codes` verified live 2026-11-19. Note: still absent from `backend/.env.example` on `main` — an example-file gap, not a missing production value. |
| BE-06 | `ALLOWED_ORIGINS` | SATISFIED | Production name present (topology doc). |
| BE-07 | `STRIPE_SECRET_KEY` | STILL-PENDING | No live-mode value may be set while payments are disabled: production reports `PAYMENT_PROVIDER=DISABLED` (topology doc), and blocker B-005 (provider contracts / production identities not selected) is open. The Aug 2026 local test-mode key claim is not current production evidence. |
| BE-08 | `STRIPE_WEBHOOK_SECRET` | STILL-PENDING | Same as BE-07; a live webhook endpoint has its own separate secret, which does not exist until live mode is approved (B-005). |
| BE-09 | `PAYMENT_PROVIDER` | STILL-PENDING | Configured in Production as `DISABLED` (topology doc) — a safe state, not enablement. Selecting/enabling a real gateway is B-005; see DEC-04 / EXT-01. |
| BE-10 | `SUPABASE_URL` | SATISFIED | Production name present; project `carhubos` verified `ACTIVE_HEALTHY` (topology doc; re-verified in PR #45 audit, 2026-12-08). |
| BE-11 | `SUPABASE_SERVICE_ROLE_KEY` (PR #10 name) | SATISFIED | Renamed on `main`: the canonical name is `SUPABASE_SECRET_KEY` ([`backend/.env.example`](../../backend/.env.example) names; Production list in topology doc). Code still accepts the legacy service-role name as fallback — [`backend/src/vault/vault-storage.service.ts`](../../backend/src/vault/vault-storage.service.ts). |
| BE-12 | `SUPABASE_VAULT_BUCKET` | SATISFIED | Production name present; private `vault-files` bucket verified (topology doc). |
| BE-13 | `TWILIO_ACCOUNT_SID` | STILL-PENDING | Not in the verified Production variable list (topology doc); production provider identity not selected (B-005). Aug 2026 local presence is not production evidence. |
| BE-14 | `TWILIO_AUTH_TOKEN` | STILL-PENDING | Same as BE-13 (B-005). |
| BE-15 | `TWILIO_WHATSAPP_NUMBER` | STILL-PENDING | Aug 2026 value was Twilio's shared sandbox; no approved own sender is recorded on `main`. See EXT-02 / DEC-08 and blocker B-005. |
| BE-16 | `NODE_ENV` | SATISFIED | Set to `production` by the image, not a founder-supplied secret — [`backend/Dockerfile.vercel`](../../backend/Dockerfile.vercel). |
| BE-17 | `PORT` | STALE-DROPPED | PR #10 itself said hosts inject their own. Production is the Vercel services shape ([`vercel.json`](../../vercel.json); topology doc), so the local port slot is not a pending founder input. |
| BE-18 | `PUPPETEER_EXECUTABLE_PATH` | STILL-PENDING | Still an optional, host-dependent code fallback on `main` (PDF services read it if set). No founder value is recorded; needed only if the chosen host lacks a bundled Chromium. Low priority; re-check at staging provisioning (B-003). |

Not in PR #10 but verified since: `AI_VISION_MODE=disabled` in Production
(topology doc) — the same safe-disabled pattern as BE-09; enabling AI vision
remains gated (B-005). Not counted above because PR #10 never listed it.

## Root environment slots (PR #10: 4) — local Docker only

PR #10 labelled this section "Local Docker only · not used in production".
Production database and secrets are hosted (Supabase + Vercel, topology doc),
so none of these four is a pending *production* founder input. All four are
`STALE-DROPPED` as pending inputs; a developer running local Compose still
needs local-only values, which must never be reused in production.

| ID | Input | Verdict | Evidence |
|---|---|---|---|
| ROOT-01 | `DB_USER` (root) | STALE-DROPPED | Local Compose only (PR #10 § root env); production DB is managed Supabase (topology doc). |
| ROOT-02 | `DB_PASSWORD` (root) | STALE-DROPPED | Same as ROOT-01. |
| ROOT-03 | `DB_NAME` (root) | STALE-DROPPED | Same as ROOT-01. |
| ROOT-04 | `JWT_SECRET` (root) | STALE-DROPPED | Compose interpolation stub only; the real production value is BE-02. |

## Frontend environment slot (PR #10: 1)

| ID | Input | Verdict | Evidence |
|---|---|---|---|
| FE-01 | `NEXT_PUBLIC_API_URL` | STILL-PENDING | Production routing is same-domain via [`vercel.json`](../../vercel.json) rewrites (topology doc), so the Aug 2026 "unset → localhost" warning no longer describes production. But no Preview/Development variables exist on the Vercel project (topology doc), so a correct build-time value for Preview/staging is still pending (B-003 / PR #43 matrix). There is no `frontend/.env.example` on `main`. |

## Off-repo clicks (PR #10: 3)

| ID | Input | Verdict | Evidence |
|---|---|---|---|
| EXT-01 | Stripe → set a business name (dashboard click) | STILL-PENDING | PR #10 recorded a live Aug 2026 test: Checkout refused account-wide without it. No later doc on `main` records it as set, and production payments remain `DISABLED` (topology doc; B-005). |
| EXT-02 | Twilio → apply for an approved WhatsApp sender | STILL-PENDING | No approved sender is recorded on `main`; B-005 open. Lead time (days–weeks) still applies — start before it is needed. |
| EXT-03 | GitHub → require the CI checks on `main` | SATISFIED | Done under `P0-02` (2026-11-18): five strict required contexts, admin-enforced — [Branch protection](BRANCH_PROTECTION.md); enforcement re-verified live 2026-12-08 in the PR #45 audit. Note: the *setting* is satisfied; hosted CI *runs* are separately blocked by the account restriction B-011 / issue #40. |

## In-app inputs (PR #10: 3)

| ID | Input | Verdict | Evidence |
|---|---|---|---|
| APP-01 | GPS provider account (Settings → GPS & tracking) | STALE-DROPPED | Telematics/GPS UI is not on `main`; it exists only on unmerged PR #8. GPS is deferred behind the core pilot ([ADR-012](../../.agents/state/DECISIONS.md); board `P2-03`). |
| APP-02 | Per-vehicle device ID (Fleet → Live tracking) | STALE-DROPPED | Same as APP-01 (PR #8 only). |
| APP-03 | Seasonal / duration pricing rules (Settings → Rate tiers) | STALE-DROPPED | Rate-tiers UI is not on `main`; it exists only on unmerged PR #9. The pricing engine on `main` has no agency-configured rules surface. Revives only if PR #9 is ported (`P2-03`). |

## Founder decisions (PR #10: 9)

| ID | Decision | Verdict | Evidence |
|---|---|---|---|
| DEC-01 | Where does Fider run in production? (`deploy_target`) | SATISFIED | Answered by live evidence: Vercel, both services, domain `carhub.codes` — [`vercel.json`](../../vercel.json) + [Production topology](PRODUCTION_TOPOLOGY.md). Residual staging/promotion gap is B-009/B-003, not the target choice. |
| DEC-02 | Who hosts the production database? (`db_host`) | SATISFIED | Supabase Postgres `carhubos` (eu-west-1, `ACTIVE_HEALTHY`, PG 17) — topology doc. The *staging* database decision is separate and still pending (B-003; see blocker map). |
| DEC-03 | Late fees at seasonal rates? (`late_fees`) | STALE-DROPPED | Depends on PR #9 rate tiers (APP-03), unmerged. On `main`, late fees still use flat `pricePerDay` — [`backend/src/bookings/bookings.service.ts`](../../backend/src/bookings/bookings.service.ts). Revives with PR #9. |
| DEC-04 | Stripe test mode or live? (`stripe_mode`) | STILL-PENDING | Production is `DISABLED` (topology doc); no test/live decision record on `main` (B-005). Pairs with EXT-01, BE-07–BE-09. |
| DEC-05 | Merge the five open PRs #5–#9? (`merge_prs`) | STALE-DROPPED | Aug 2026 snapshot question, superseded: disposition is now governed by board `P0-07` / PR #42 chain and successor port PRs, and any production-affecting merge is founder-gated by B-009 + [Authority matrix](AUTHORITY_MATRIX.md). The literal "#5 → #9 order" no longer exists as a live question. |
| DEC-06 | Make CI checks required? (`required_ci`) | SATISFIED | Same underlying action as EXT-03 — done under `P0-02` ([Branch protection](BRANCH_PROTECTION.md)). `STILL-PENDING` only in the distinct B-011 sense: restoring hosted CI *execution* within included allowance. |
| DEC-07 | Translate the two new owner screens? (`i18n_new`) | STALE-DROPPED | The two screens (GPS tracking, rate tiers) are not on `main` (APP-01/APP-03; PRs #8/#9 unmerged). Revives if those features land. |
| DEC-08 | Do you have your own WhatsApp sender? (`whatsapp_sender`) | STILL-PENDING | Same underlying action as EXT-02 / BE-15; no approved sender recorded (B-005). |
| DEC-09 | Production domain? (`domain`) | SATISFIED | `carhub.codes` → `www.carhub.codes`, verified live (topology doc). This is the input behind BE-05/BE-06; FE-01 preview/staging residue remains. |

## PR #10 status table — covered, no extra rows

PR #10's opening "Where things stand" table (database+auth, file vault,
payments, GPS/telematics, WhatsApp, deploy, five open PRs) contains no input
that is not already a slot or decision above: database/auth → BE-02–BE-06,
DEC-02; file vault → BE-10–BE-12; payments → BE-07–BE-09, EXT-01, DEC-04;
GPS → BE-01, APP-01/APP-02; WhatsApp → BE-13–BE-15, EXT-02, DEC-08; deploy →
DEC-01, DEC-09, FE-01; five PRs → DEC-05. Its Aug 2026 local-state claims
("working locally", "key works", "not started") are superseded by the
2026-11-19 topology audit and must not be reused as current state.

## Blocker map (board B-003…B-006, B-009, B-011) — cross-reference, not extra rows

Blockers live in `.agents/state/BLOCKERS.md` on each task branch (read here,
never edited by this extraction) and are summarised on the
[Execution board](../progress/EXECUTION_BOARD.md) side. Mapping to rows above:

| Blocker | Still requires from founder | Rows |
|---|---|---|
| B-003 Managed PostgreSQL / staging / PITR not accepted (`P1-02`) | Staging service, region, access and budget decision; distinct staging credentials/URLs; keep-vs-stop call on the Azure staging PostgreSQL Flexible Server (`fider-staging-pg-dk-20261122`, Ready per PR #45 audit 2026-12-08 — this supersedes PR #43's "staging not provisioned / empty resource group" note). Production DB choice itself is settled (DEC-02). | BE-04 (staging residue), BE-18, FE-01, DEC-01/02 (residue) |
| B-004 Legal / business operator inputs incomplete | Business identity/contact, Moroccan counsel review, retention schedule, subprocessors, approved operator process. **Not in PR #10 at all** — carried here only as a pointer; no PR #10 row satisfies it. EXT-01 (Stripe business name) is a provider-dashboard field, not legal-operator identity. | — (gap in PR #10) |
| B-005 Provider contracts / production identities not selected | Real payment enablement, outbound email/SMS/WhatsApp identities, AI processing, telemetry ingestion — each per-feature. Unavailable providers stay disabled. | BE-07, BE-08, BE-09, BE-13, BE-14, BE-15, EXT-01, EXT-02, DEC-04, DEC-08 |
| B-006 Pilot agencies / support ownership not selected (`P3-05`) | Named agencies, onboarding owner, support/on-call owner, signed pilot terms. **Not in PR #10** — pointer only. | — (gap in PR #10) |
| B-009 `main` auto-deploys without production migration gate | Founder/release-owner approval for every production-affecting merge; staged release/promotion procedure (`P0-06` → `P1-02` → `P1-03`). | DEC-01 (residue), DEC-05 |
| B-011 Required CI cannot start (issue #40; branch-blocker record on PR #43) | Restore included GitHub Actions access **without paid overages**; then rerun exact-head checks. Branch-protection *setting* is already satisfied (EXT-03/DEC-06); this is about execution. | EXT-03, DEC-06 (residue) |

## What remains for the founder (unique actions, deduplicated)

1. **Payments:** decide test-vs-live (DEC-04), set the Stripe business name
   (EXT-01), then provide live-mode key + webhook secret in the host's secret
   store — never in chat or repo (BE-07, BE-08, BE-09). Governed by B-005.
2. **WhatsApp:** start/confirm the approved-sender application (EXT-02), then
   provide the production Twilio identity in the secret store (BE-13–BE-15).
   B-005.
3. **Staging:** accept the B-003 service/region/access/budget decision,
   including keep-vs-stop for the Azure staging PostgreSQL server; distinct
   staging values (DB URL, origins, frontend API URL) follow from it
   (BE-04 residue, FE-01, BE-18). B-003.
4. **Legal/operator + pilot:** supply B-004 inputs and name B-006 pilot
   agencies/support owners. Neither was asked in PR #10; both still gate
   real-user handling (`P3-05`).
5. **GitHub account:** resolve the Actions usage block within included
   allowance (B-011 / issue #40) so required checks can execute again.
6. **Release gate:** keep founder approval on production-affecting merges
   until B-009's staged release path exists.

Everything else in PR #10 is either evidenced as satisfied in production
(14 rows) or is tied to unmerged PR #8/#9 features / local-only slots /
superseded Aug 2026 questions (12 rows) and needs no founder input today.

## Maintenance

Update a row's verdict only with dated evidence (topology re-audit, board
blocker closure, or PR #43 matrix once merged). If PR #8 or PR #9 is ported
under `P2-03`, BE-01, APP-01–APP-03, DEC-03 and DEC-07 must be re-verdicted
in the same change. Never record secret values in this file.
