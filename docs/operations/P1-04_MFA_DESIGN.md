# P1-04 — Privileged MFA, Session Revocation and Impersonation Design

**Task:** `P1-04` (see [Execution Board](../progress/EXECUTION_BOARD.md))
**Status:** Design only — no code, schema or configuration change in this document
**Codebase audited:** `origin/main` at `a854a21`
**Board acceptance:** ROOT_ADMIN/OWNER MFA and recovery pass; session revoke
proven; impersonation time-bound/audited
**Scope of this document:** inventory of the current auth/session lifecycle
with `file:line` evidence, threat model, options analysis, a phased
recommendation, implementation slices, and a test plan mapped to acceptance.

This document names secret *variables* only. It contains no secret values,
tokens, or customer data.

---

## 1. Current state — verified from code

### 1.1 Token issuing and login

- Passwords are hashed with bcrypt (cost 10) at registration and compared at
  login: `backend/src/auth/auth.service.ts:47`, `backend/src/auth/auth.service.ts:403`.
- There is **no password-reset flow anywhere in the backend or frontend**
  (no `forgot`/`reset-password` route, DTO or page). Account recovery today
  therefore has no self-service path at all — see §1.6 and §5.4.
- A successful login/register/verify-email mints one JWT and returns it both
  as the `access_token` response field **and** as a cookie
  (`backend/src/auth/auth.service.ts:397` login;
  `backend/src/auth/auth.controller.ts:32` register cookie,
  `backend/src/auth/auth.controller.ts:49` login cookie).
- The JWT module is configured with a single 7-day expiry for every token:
  `backend/src/auth/auth.module.ts:20` (`signOptions: { expiresIn: '7d' }`).
- JWT claims minted at login are `sub`, `email`, `role`, `agencyId`,
  `isVerified`, `onboardingStatus` (`backend/src/auth/auth.service.ts:423`
  payload; the same shape in `issueSessionForUser` at
  `backend/src/auth/auth.service.ts:366`). There is **no `jti`, no session id,
  and no token-version claim**.
- `JWT_SECRET` is read from the environment and startup/verifier fail fast
  when it is missing (`backend/src/auth/auth.module.ts:7`,
  `backend/src/auth/auth.guard.ts:18`). The secret variable name is the only
  secret detail recorded here.

### 1.2 Cookie vs Bearer, and the guard

- `AuthGuard.extractTokenFromHeader` returns the `infinity_token` cookie
  first and only falls back to `Authorization: Bearer` when no cookie is
  present: `backend/src/auth/auth.guard.ts:134`–141. A stolen/replayed
  Bearer copy therefore works in parallel with the cookie for the full
  token lifetime.
- The guard verifies the JWT, copies the payload to `request.user` with
  `id = sub`: `backend/src/auth/auth.guard.ts:39`–46. Authorization
  decisions downstream (`RolesGuard`, `CapabilitiesGuard`) trust the
  **claims in the token**, not a fresh database read:
  `backend/src/common/guards/roles.guard.ts:9`,
  `backend/src/common/guards/capabilities.guard.ts:54`.
- Cookie flags at login: `httpOnly: true`, `secure` only when
  `NODE_ENV === 'production'`, `sameSite: 'lax'`, `path: '/'`,
  `maxAge` 7 days — `backend/src/auth/auth.controller.ts:32`–38 (same shape
  at `:49` and in `backend/src/saas-admin/saas-admin.controller.ts:28`).
  `httpOnly` blocks cookie theft via XSS, but the token is *also* returned
  in the JSON body (`access_token`), so it is present in JS-accessible
  response data.
- Frontend calls use `withCredentials: true` (the cookie), not a stored
  Bearer token: `frontend/src/lib/api.ts:12`; login is a plain
  email+password POST with no second-step branch:
  `frontend/src/lib/contexts/AuthContext.tsx:69`–93.

### 1.3 The verified/onboarding gates — and their two holes

- `ROOT_ADMIN` bypasses **both** the email-verification gate and the OWNER
  onboarding gate, returning `true` before either check runs:
  `backend/src/auth/auth.guard.ts:60`–62. `CapabilitiesGuard` adds a second
  platform bypass: `backend/src/common/guards/capabilities.guard.ts:54`.
- For other roles the verification gate reads the JWT `isVerified` claim,
  optionally upgrades it from the DB, and then rejects **only when the value
  is exactly `false`**: `backend/src/auth/auth.guard.ts:71`–93, with the
  strict comparison at `backend/src/auth/auth.guard.ts:85`. A token whose
  claim is **missing (`undefined`) passes**. (This is exactly how
  impersonation tokens, minted without an `isVerified` claim — §1.5 — get
  through.)
- The DB fallback can only upgrade `false → true`; it never downgrades a
  `true` claim or catches a user who was later unverified/scrubbed.
- The OWNER onboarding gate re-reads agency onboarding state from the DB
  when Prisma is injected (`backend/src/auth/auth.guard.ts:99` onwards),
  but the `ROOT_ADMIN` bypass at `:60` skips it entirely.

**Design consequence:** any new MFA gate must (a) sit *above* the
`ROOT_ADMIN` bypass or explicitly exempt only the verified/onboarding
checks, and (b) fail closed on a missing/false claim. Copying the
`=== false` pattern for MFA would silently admit claim-less tokens.

### 1.4 Sessions: there is no server-side session

- No session store, refresh-token, token-version, `jti`, denylist or
  revocation mechanism exists in `backend/src`, `backend/prisma/schema.prisma`
  or the frontend auth code (searched for
  `refresh|tokenVersion|jti|revok|session` — hits are consent grants and
  customer blacklisting, unrelated to auth sessions).
- **Logout is cosmetic:** `POST /auth/logout` only clears the cookie
  (`backend/src/auth/auth.controller.ts:105`–114). A copied Bearer token
  (or the `access_token` from the login response body) remains valid until
  its 7-day expiry.
- By the same token, there is **no way to revoke a compromised session, a
  single device, or all sessions for a user** — and because `RolesGuard`
  trusts the `role` claim, a demoted/deleted privileged user's token keeps
  its old role until expiry. Account deletion scrubs the user row
  (`backend/src/auth/auth.service.ts:486`, scrub at `:591`) but does not
  invalidate outstanding tokens, and the `ROOT_ADMIN` bypass at
  `auth.guard.ts:60` performs no DB existence check at all.
- Auth endpoints are throttled per-process via `@nestjs/throttler`
  (`backend/src/auth/auth.controller.ts:11`–17, applied at `:23`, `:43`,
  `:82`; global guard in `backend/src/app.module.ts`). This is a useful
  precedent for MFA attempt limiting, but it is in-memory/per-instance.

### 1.5 Impersonation (founder support access)

- Endpoint: `POST /saas-admin/agency/:id/impersonate`, class-gated to
  `ROOT_ADMIN` (`backend/src/saas-admin/saas-admin.controller.ts:41`–42,
  handler at `:115`). Sets the session cookie with a 30-minute `maxAge`
  (`:121`–124).
- Service re-checks the caller is `ROOT_ADMIN` in the DB before issuing
  (`backend/src/saas-admin/forensic.service.ts:54`), looks up the agency
  OWNER (`:30`), and *refuses to impersonate another platform admin*
  (`:42`–49). A general `impersonateUser` by-id method exists in the service
  but has **no controller route** — only tests call it.
- The impersonation JWT is a normal user token (target's
  `sub/email/role/agencyId`) plus `isImpersonated: true` and
  `impersonatorId`, with a 30-minute TTL
  (`backend/src/saas-admin/forensic.service.ts:12`, `:85`–94). It carries
  **no `isVerified`/`onboardingStatus` claims** — it passes the guard only
  because of the undefined-claim behaviour in §1.3.
- **Audit on start only:** `IMPERSONATE_START` is logged with the founder as
  actor before the token is minted (`forensic.service.ts:75`–82).
  `POST /auth/exit-impersonation` (`backend/src/auth/auth.controller.ts:125`)
  mints a fresh 7-day founder session via `issueSessionForUser`
  (`auth.service.ts:366`) but writes **no audit record for the exit**, and
  there is no server-side record of *active* impersonations to list or kill.
- **Attribution gap during impersonation:** actions taken while impersonating
  are audited (where the calling service logs) with `actorId = target user`,
  because the guard sets `id = sub` (`auth.guard.ts:46`). The platform audit
  view enriches actor from that id (`backend/src/audit-logs/audit-logs.service.ts:46`),
  so follow-on actions do not, by themselves, name the impersonator — only
  the initial `IMPERSONATE_START` row does.
- Audit storage itself is sound for this purpose: `AuditLog` rows carry
  `actorId`, `action`, `entityType/Id`, before/after JSON and `createdAt`
  (`backend/prisma/schema.prisma:288`), written via
  `AuditLogsService.log` (`backend/src/audit-logs/audit-logs.service.ts:8`).

### 1.6 Email verification tokens (the only hashed-token pattern today)

- `EmailVerificationToken` model: `tokenHash` unique, `userId`, `email`,
  `expiresAt`, `usedAt` (`backend/prisma/schema.prisma:125`–138).
- Raw tokens are 32 random bytes, stored only as SHA-256 hashes via
  `hashToken` (`backend/src/auth/auth.service.ts:35`, used at `:51`, `:184`),
  24-hour expiry, single-use via `usedAt` (`auth.service.ts:179` onwards).
- This is a signup-verification flow only — it is **not** a login second
  factor and **not** a password-reset flow (none exists, §1.1).
- Transactional email goes through `EmailService` with a Resend provider in
  production and a development provider that fails closed in production when
  `RESEND_API_KEY` (name only) is absent
  (`backend/src/email/email.service.ts:14`–27). Any email-based factor must
  inherit that fail-closed behaviour and must not silently degrade to the
  dev provider.

### 1.7 User model today

`User` (`backend/prisma/schema.prisma:85`–122) has `id`, `email`, `password`,
`name`, `role` (free string: `ROOT_ADMIN | OWNER | MANAGER | AGENT | RENTER`),
`isVerified`, `emailVerifiedAt`, `agencyId` and relation fields.
**There are no MFA fields** — no TOTP secret, no WebAuthn credential relation,
no recovery codes, no `tokenVersion`, no session relation. `role` being a
plain string (not an enum) means privileged checks must keep reading the
DB-stored value at enrolment/revocation time, not assume schema constraints.

### 1.8 Gap summary vs P1-04 acceptance

| Acceptance clause | Current state | Gap |
|---|---|---|
| ROOT_ADMIN/OWNER MFA | Password only; no second factor, no enrolment, no recovery codes (§1.1, §1.7) | **Not met** |
| Recovery pass | No password reset; only signup email verification (§1.6); no break-glass procedure | **Not met** |
| Session revoke proven | Stateless 7-day JWT; logout clears cookie only; no inventory (§1.4) | **Not met** |
| Impersonation time-bound | 30-min TTL exists (forensic `:12`, controller `:124`) | Met, but see audit gaps |
| Impersonation audited | `IMPERSONATE_START` logged; no end/exit log; in-session actions attributed to target (§1.5) | **Partially met** |

---

## 2. Threat model — ROOT_ADMIN / OWNER compromise

Assets: platform-wide tenant access and billing (`ROOT_ADMIN`,
`backend/src/saas-admin/saas-admin.controller.ts:41`), agency fleet,
customer PII and documents, payments, and the ability to impersonate any
OWNER. A single compromised privileged password currently yields 7 days of
unrevocable, unmonitored access (§1.4).

| # | Threat | Current exposure (evidence) | MFA/session control that addresses it |
|---|---|---|---|
| T1 | Credential phishing / password reuse against founder or OWNER | Password-only login (`auth.service.ts:397`); no second factor | Mandatory second factor (TOTP/WebAuthn); phishing-resistant passkeys preferred for ROOT_ADMIN |
| T2 | Session/token theft and replay (copied Bearer or body `access_token`) | Cookie-preferred but Bearer accepted (`auth.guard.ts:134`); token also returned in JSON body; 7-day life (`auth.module.ts:20`) | Shorter privileged TTLs; revocation (token version/session store, §5.3); consider not returning `access_token` in body for privileged logins |
| T3 | "Logout"/containment failure — incident response cannot kill a session | Logout clears cookie only (`auth.controller.ts:105`) | Server-side revoke proven by test (§6); revoke-all on password/MFA change and on account scrub |
| T4 | Privilege persistence after demotion/deletion | Role trusted from JWT claim (`roles.guard.ts:9`); ROOT bypass skips DB (`auth.guard.ts:60`) | DB token-version/session check for privileged roles on every request (§5.3) |
| T5 | Email compromise collapses recovery | Signup verification is email-only (§1.6); no reset flow exists to fall back on | Email OTP must never be the sole ROOT_ADMIN factor or sole recovery path; backup codes + out-of-band break-glass (§5.4) |
| T6 | Real-time phishing relay of TOTP/email codes | TOTP and email OTP are relayable; WebAuthn is origin-bound | Phase ROOT_ADMIN to WebAuthn/passkeys; keep TOTP as fallback with short pending-token TTL and throttling |
| T7 | Insider/abuse via impersonation | START audited, exit not; in-session actions show target as actor (§1.5) | END audit, impersonator-stamped audit, active-impersonation inventory/kill switch (§5.5) |
| T8 | MFA fatigue / brute force of the second step | Throttling exists for auth routes (`auth.controller.ts:11`) but is per-instance in-memory | Dedicated low limits on verify endpoints, attempt counters and lockout/backoff, audit failures |
| T9 | Recovery social engineering ("reset my MFA") | No procedure exists; an ad-hoc reset would become the weakest link | Documented break-glass (§5.4): out-of-band founder verification, forced re-enrolment, token-version bump, audit |
| T10 | Lost/stolen authenticator or phone | No recovery codes today | Single-use hashed backup codes; regeneration invalidates old set; audit each use |

Out of scope for P1-04: SSO/OIDC federation, step-up authorisation framework
beyond impersonation/MFA, and hardware-key procurement (passkeys use
platform authenticators already on founder/owner devices).

---

## 3. Options analysis

All options are self-hosted/open-source — **no paid MFA service** is required.
Versions below are starting points to pin at implementation time after a
maintenance check; the backend is NestJS 11 + Prisma 5
(`backend/package.json`), frontend Next.js 16/React 19.

### 3.1 TOTP authenticator apps

- **How:** server generates a per-user secret, enrols via `otpauth://` URL/QR,
  verifies 6-digit codes (30 s step, ±1 step window).
- **Libraries:** `otplib` (framework-agnostic TOTP/HOTP, works fine inside a
  Nest provider) for generation/verification; `qrcode` to render the enrolment
  QR as a data URL. Alternative `otpauth` is also viable; pick one and pin it.
- **Storage:** secret **encrypted at rest** (AES-256-GCM via Node `crypto`)
  under a dedicated env var (name only, e.g. `MFA_ENCRYPTION_KEY`); never
  store the plaintext secret, and never reuse `JWT_SECRET` for this.
- **Effort/risk:** Lowest effort of the three. Works on any phone, offline.
  Risks: relay phishing (T6), secret theft if the DB+key leak together,
  user lockout mitigated by backup codes. Replay within a window must be
  prevented by recording the last accepted timestep per credential.

### 3.2 WebAuthn / passkeys

- **How:** FIDO2 registration/authentication bound to this origin (RP ID =
  production host from `PUBLIC_APP_URL`, name only here). Challenge-response;
  nothing secret leaves the authenticator; phishing-resistant by construction.
- **Libraries:** `@simplewebauthn/server` + `@simplewebauthn/browser`
  (open-source, plain TypeScript functions — no Nest adapter needed).
- **Storage:** credential public keys + counter last-used values; short-lived
  server-side challenges (hashed, expiring, single-use — same pattern as
  `EmailVerificationToken`, `schema.prisma:125`).
- **Effort/risk:** Highest effort (registration ceremony, challenge handling,
  device management UI, no-device fallbacks). Best security. Needs HTTPS
  secure context (already true in production) and an RP ID decision (§7).
  Synced passkeys blur "possession" semantics, but remain far stronger than
  passwords/TOTP for this population.

### 3.3 Email OTP

- **How:** 6-digit (or token-link) code sent via the existing `EmailService`
  (`backend/src/email/email.service.ts:8`), hashed at rest exactly like
  verification tokens (`auth.service.ts:35`), short expiry (≤10 min),
  single-use, throttled.
- **Effort/risk:** Low effort (email plumbing exists; dev provider fails
  closed in production at `email.service.ts:22`). **Weakest factor:** whoever
  controls the mailbox controls the factor (T5), codes are relay-phishable,
  and delivery depends on the provider. Acceptable only as a *fallback* for
  OWNER enrolment friction or as a recovery *signal* — never as the sole
  ROOT_ADMIN factor, and never as the sole recovery path.

### 3.4 Comparison

| Criterion | TOTP apps | WebAuthn/passkeys | Email OTP |
|---|---|---|---|
| Phishing resistance | Low (relayable) | **High (origin-bound)** | Low |
| Extra cost | Free (OSS) | Free (OSS) | Free (existing Resend path) |
| Implementation effort | **Low** | Medium–high | Low |
| User friction | Medium (app enrolment) | Low after enrolment | Low |
| Lockout risk | Medium (mitigated by backup codes) | Medium (device loss; backup codes/passkey #2) | Low |
| Depends on email security | No | No | **Yes — single point** |
| Recommendation | **Phase 1 factor for ROOT_ADMIN, then OWNER** | **Target state; ROOT_ADMIN first, then OWNER** | Fallback only, OWNER-scoped, founder decision (§7) |

---

## 4. Recommendation — phased rollout

### Phase 0 — Decisions and staging proof (no prod change)

- Founder records the decisions in §7 (factor order, grace/lockout policy,
  email-OTP permissibility, break-glass custody, RP ID).
- Implement behind a flag/env kill-switch (name only) in staging first;
  ROOT_ADMIN enrolment forced in staging before any production deadline.

### Phase 1 — ROOT_ADMIN first

1. **Mandatory enrolment on next login** for every `ROOT_ADMIN`: password
   login returns a short-lived *pending* token (claim `mfaPending: true`,
   ≤10 min) that the guard accepts **only** for the MFA enrolment/verify and
   logout routes — never for business APIs, saas-admin, or impersonation.
2. Enrol TOTP (QR + manual secret), confirm with one live code, then issue
   8–10 single-use backup codes shown **once** (hashed at rest, §5.4).
3. Subsequent logins: password → pending → TOTP verify → full session.
   The full session gains `mfaVerified: true` (and later `amr`/`authTime`
   claims if needed).
4. Guard change: privileged MFA check runs **before** the ROOT bypass
   (`auth.guard.ts:60`) and fails closed on missing/false (§1.3).
   Non-privileged roles are unaffected in this phase.
5. Ship token-version revocation (§5.3) in the same phase so the board
   clause "session revoke proven" is testable immediately.
6. Impersonation requires a fully MFA-verified ROOT session (pending tokens
   rejected), plus the audit fixes in §5.5.

### Phase 2 — OWNER next

- Same flow for `OWNER` (TOTP mandatory after a founder-set grace period;
  §7). The OWNER onboarding gate (`auth.guard.ts:99`) and verification gate
  remain, but MFA check precedes them: pending tokens may only reach
  `/auth/me`, MFA endpoints and logout.
- Optional WebAuthn enrolment offered alongside TOTP; email OTP, if enabled
  at all, OWNER-only fallback with ≤10-minute hashed codes and strict
  throttling (founder decision, §7).

### Phase 3 — Passkeys as the privileged default

- ROOT_ADMIN, then OWNER, enrol WebAuthn credentials; TOTP remains as a
  fallback factor. Step-up (fresh WebAuthn/TOTP) required before
  impersonation start and before MFA reset/regeneration.

---

## 5. Detailed design

### 5.1 Data model (additive; implementation slice, not this doc)

- `User` additions: `mfaEnrolledAt DateTime?`, `tokenVersion Int @default(0)`
  (see §5.3). Keep `role` string as-is for this task.
- `MfaCredential` (new): `userId`, `type` (`TOTP` | `WEBAUTHN`),
  `secretEncrypted` (TOTP, AES-256-GCM ciphertext) **or** WebAuthn fields
  (`credentialId`, `publicKey`, `counter`), `lastUsedStep`/`counter` for
  replay protection, `createdAt`, `lastUsedAt`, `revokedAt`.
- ONE more consideration: add `name/label` per credential (e.g. "Founder
  phone — TOTP") so users can tell devices apart when revoking.
- `MfaRecoveryCode` (new): `userId`, `codeHash` (SHA-256, pattern of
  `auth.service.ts:35`), `usedAt`, `createdAt`.
- Challenges (WebAuthn/email OTP): reuse the `EmailVerificationToken` shape
  (`schema.prisma:125`) — hashed, expiring, single-use — in a dedicated
  table rather than overloading the signup-verification table.
- Every security-relevant transition writes an `AuditLog` row (§5.6).

### 5.2 Login / enrolment flow

1. `POST /auth/login` (password): if the user is privileged and enrolled →
   issue pending token only. If privileged and **not** enrolled → pending
   token with enrolment-required semantics; business routes stay closed.
2. `POST /auth/mfa/enrol` (pending or full session, password-fresh): returns
   `otpauth://` URL + QR data URL. Secret held server-side encrypted;
   enrolment completes only after `POST /auth/mfa/enrol/confirm` accepts a
   live code (prevents bricking on a mistyped secret).
3. `POST /auth/mfa/verify` (pending token): TOTP/WebAuthn/(OWNER email OTP);
   on success issue the full session, audit `MFA_VERIFIED`. Throttle hard
   (stricter than the generic auth throttle at `auth.controller.ts:11`),
   count failures per user, back off/lock pending token after N failures.
4. Frontend: `AuthContext.login` (`frontend/src/lib/contexts/AuthContext.tsx:69`)
   learns a `mfaRequired` branch → `/mfa` page; the axios interceptor
   (`frontend/src/lib/api.ts:35`) gains an `MFA_REQUIRED` 403 branch mirroring
   `EMAIL_VERIFICATION_REQUIRED`. Public-prefix list must include `/mfa` so
   the 401 redirect does not loop.

### 5.3 Session revocation design

Options considered:

| Option | Mechanism | Strengths | Weaknesses |
|---|---|---|---|
| **A. Token version (recommended slice 1)** | `User.tokenVersion` int; JWT claim `tv` must equal DB value for privileged roles; bump to revoke-all | Small change; works for cookie **and** Bearer; instant global kill (password change, MFA reset, suspected compromise, account scrub) | All-or-nothing per user; one extra indexed DB read per privileged request (populations are small) |
| B. Server session store (recommended slice 2) | `UserSession` rows (`jti` hash, user, created/expires/revoked, IP/UA); guard checks live session | Per-device inventory + single-session revoke; satisfies "session inventory" wording of P1-04 | More code/migration; per-request lookup for all holders eventually; cleanup job |
| C. Denylist by `jti` | Revoked-token table checked in guard | Minimal for killing one known token | List grows to TTL; no inventory; misses stolen copies not yet listed |

**Recommendation:** ship **A now** for `ROOT_ADMIN`/`OWNER` (guard DB-checks
`tokenVersion` + that the user still exists with the claimed role — closing
the §1.4 persistence hole), prove revoke with a test (§6), then add **B** to
provide the session inventory UI/API P1-04 names. In B, every full login
creates a session row whose `jti` hash is embedded in the JWT; the guard
requires a live row for privileged roles. Impersonation tokens get their own
session rows so active impersonations can be listed/killed (§5.5).

Also in scope: bump `tokenVersion` (and revoke sessions) on password change,
MFA enrol/reset, recovery-code use, account deletion scrub, and any manual
founder containment action. Consider shortening privileged token TTL when B
lands (founder decision, §7); until then 7 days (`auth.module.ts:20`) is
mitigated by A/B, not by expiry.

### 5.4 Recovery and backup codes

- **Backup codes (primary recovery):** 8–10 single-use codes at enrolment,
  shown once, SHA-256 hashed (existing `hashToken` pattern,
  `auth.service.ts:35`), each consumed atomically (`usedAt` stamp) and
  audited (`MFA_RECOVERY_CODE_USED`). Regeneration requires a fresh factor +
  password and invalidates the previous set. Displaying/storing plaintext
  codes anywhere server-side is prohibited.
- **Lost authenticator, codes exhausted / ROOT_ADMIN lockout (break-glass):**
  out-of-band founder procedure, *not* an email link: verify identity via a
  pre-agreed channel held by the founder, record an audit entry, bump
  `tokenVersion`, clear MFA enrolment, force re-enrolment at next login.
  The runbook itself is a later ops slice; this design only fixes its
  properties: two-person where possible (founder + second approver),
  time-boxed, fully audited, never self-service email-only (T5/T9).
- **OWNER recovery:** platform-assisted reset by an MFA-verified
  `ROOT_ADMIN` following the same audit/bump/force-re-enrol properties;
  distinct from impersonation (recovery must not grant tenant read access).
- No password-reset endpoint is introduced by this design; if one is ever
  added it must require the existing second factor or the break-glass path
  for privileged accounts (founder decision, §7).

### 5.5 Impersonation — time-boxing and audit requirements

Keep what works (30-min TTL, `forensic.service.ts:12`; ROOT re-check,
`:54`; refuse platform-admin targets, `:49`) and close the §1.5 gaps:

1. **Time-box:** keep ≤30 min (founder may tighten, §7); token expiry is
   enforced by the JWT `exp` already present; with session-store option B,
   also record `expiresAt` server-side. No silent renewal — re-impersonation
   is a new audited start.
2. **Audit start *and* end:** log `IMPERSONATE_END` on
   `POST /auth/exit-impersonation` (`auth.controller.ts:125`) and on natural
   expiry where detectable; include impersonator, target, agency, reason
   (require a reason field at start — founder decision §7).
3. **Attribution:** while `isImpersonated`, audit writers must stamp the
   *impersonator* as actor (or record `impersonatorId` in `afterState`) so
   in-session actions cannot masquerade as the target's. Minimum viable:
   propagate `impersonatorId` into `AuditLogsService.log` calls made from
   impersonated sessions.
4. **Inventory/kill:** list active impersonations (session rows, option B)
   and allow founder kill-switch revocation; exit-impersonation must also
   re-verify the impersonator still exists as `ROOT_ADMIN` *with MFA*
   before minting the restored 7-day session (today it trusts the claim,
   `auth.controller.ts:133`).
5. Remove or route the unexposed `impersonateUser` service method
   (`forensic.service.ts:42`) — dead privileged code must not linger
   unreviewed; either expose it behind the same controller/audit rules or
   delete it in the implementation slice.

### 5.6 Audit events (all via `AuditLogsService.log`, `audit-logs.service.ts:8`)

`MFA_ENROLLED`, `MFA_VERIFIED`, `MFA_FAILED`, `MFA_RECOVERY_CODE_USED`,
`MFA_RESET`, `MFA_CREDENTIAL_REVOKED`, `SESSION_REVOKED`,
`SESSIONS_REVOKED_ALL`, `TOKEN_VERSION_BUMPED` (or fold into the above),
`IMPERSONATE_START` (exists), `IMPERSONATE_END` (new). Rules: never log
codes, secrets, tokens or QR contents; failures logged without the attempted
code; privileged events visible in the existing platform audit view
(`audit-logs.service.ts:46`).

---

## 6. Implementation slices and test plan

Indicative slices (each its own PR; schema slices need the migration gate in
[AUTHORITY_MATRIX](./AUTHORITY_MATRIX.md)):

| Slice | Content | Key files (indicative) |
|---|---|---|
| S0 | Founder decisions (§7) recorded; staging flag (name only) | this doc, board |
| S1 | Schema: `User.tokenVersion`, `MfaCredential`, `MfaRecoveryCode`, challenge table; migration rehearsal | `backend/prisma/schema.prisma` |
| S2 | MFA module: TOTP enrol/verify + backup codes + pending token; throttling; audit events | new `backend/src/auth/mfa/*`, `auth.guard.ts`, `auth.service.ts`, `auth.controller.ts` |
| S3 | Guard: privileged fail-closed check before ROOT bypass; token-version (+user-exists/role) DB check | `backend/src/auth/auth.guard.ts` |
| S4 | Frontend: `/mfa` step, enrolment + backup-code display, OWNER settings, interceptor branch | `frontend/src/lib/contexts/AuthContext.tsx`, `frontend/src/lib/api.ts`, new pages |
| S5 | Session store + inventory/revoke UI/API; privileged TTL review | `schema.prisma`, `auth.guard.ts`, saas-admin/settings UI |
| S6 | Impersonation hardening (§5.5) + WebAuthn phase-3 credentials | `forensic.service.ts`, `saas-admin.controller.ts`, `auth.controller.ts` |

Test plan mapped to board acceptance:

| Board acceptance | Test / evidence |
|---|---|
| ROOT_ADMIN MFA + recovery pass | Unit+e2e: ROOT login without enrolment → pending only (business API 403 `MFA_REQUIRED`); enrol+confirm works; wrong code rejected and throttled; backup code logs in once, second use fails; WebAuthn ceremony test in phase 3; recovery-code regeneration invalidates old set |
| OWNER MFA + recovery pass | Same suite parametrised for OWNER; grace-period config test; pending token cannot reach onboarding/business routes |
| Session revoke proven | e2e: login → token works → revoke-all (`tokenVersion` bump) → same token 401 on next request (cookie **and** Bearer); single-session revoke after S5; deleted/demoted user token rejected (closes §1.4) |
| Impersonation time-bound/audited | Existing forensic specs (`backend/src/saas-admin/forensic.service.spec.ts`) extended: expired (31-min) token rejected; START+END audit rows present with reason; in-session action attributed to impersonator; non-MFA ROOT session cannot start impersonation; platform-admin target refused (existing) |
| No regressions | Existing auth suites stay green: `auth.guard.spec.ts`, `auth.service.spec.ts`, `email-verification.spec.ts`; verified/onboarding gates unchanged for non-privileged roles; undefined-claim regression test for MFA (claim-less token for enrolled privileged user → 403, not pass) |

Verification hygiene for every slice: no secret values in code/logs/tests
fixtures beyond throwaway test secrets; `git diff --check` clean; migration
rehearsed on a disposable database before production-shaped staging.

---

## 7. Open founder decisions

1. **Factor order:** TOTP-first (this recommendation) or passkeys-first for
   ROOT_ADMIN? WebAuthn RP ID / allowed origins for production and staging.
2. **OWNER mandate:** grace period length, and consequence of non-enrolment
   (hard block vs limited read-only) after the deadline.
3. **Email OTP:** permitted for OWNER only, or not at all? (Recommendation:
   OWNER fallback only, never ROOT_ADMIN, never sole recovery.)
4. **Break-glass custody:** who holds/approves ROOT_ADMIN recovery, what
   out-of-band verification channel, and where the sealed procedure lives.
5. **Privileged session TTL:** keep 7 days with revocation, or shorten
   (e.g. 24 h for ROOT_ADMIN) once the session store lands?
6. **Impersonation:** tighten below 30 min? Require a free-text reason at
   start? Require step-up (fresh factor) immediately before start?
7. **Backup-code count/length** and whether codes are also issued to
   non-privileged roles later.
8. **Dead code:** expose `impersonateUser` under the same rules or delete it?
9. **`access_token` in response bodies:** stop returning it for privileged
   logins (cookie-only) to shrink T2 exposure?

---

## 8. References (internal)

- [Execution Board](../progress/EXECUTION_BOARD.md) — P1-04 row and Phase-1 context
- [Authority Matrix](./AUTHORITY_MATRIX.md) — who may approve schema/migration and secret changes
- [Production Topology](./PRODUCTION_TOPOLOGY.md) — deployment path and env-var names (names only)
- Code audited at `a854a21`: `backend/src/auth/*`, `backend/src/saas-admin/forensic.service.ts`, `backend/src/saas-admin/saas-admin.controller.ts`, `backend/src/common/guards/*`, `backend/src/audit-logs/*`, `backend/src/email/*`, `backend/prisma/schema.prisma`, `frontend/src/lib/contexts/AuthContext.tsx`, `frontend/src/lib/api.ts`
