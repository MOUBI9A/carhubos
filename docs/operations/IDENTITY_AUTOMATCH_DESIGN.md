# Deferred PR #7 Auto-Match (`verify-identity`) Design — CarHubOS / Fider

**Status:** Design only — no code, schema, migration, or configuration changes in this document.  
**Scope:** Architectural and security design for the deferred auto-match identity-verification flow originally proposed in PR #7 (`feat(trust): real Customer to renter-User link (invite + auto-match)`), scoped for selective reimplementation under board task `P2-03` after `P1-05` and migration rehearsal (`P1-02`/`P1-03`).  
**Canonical references:** `AGENTS.md`, `docs/operations/PLATFORM_READINESS_MASTER_PLAN_20261117.md`, `docs/progress/EXECUTION_BOARD.md`, `docs/operations/PR_DISPOSITION.md`, `docs/operations/ENVIRONMENT_PROVIDER_DATA_MATRIX.md`, `docs/operations/P1-01_PROVENANCE_AUDIT_2026-12-08.md`, `.agents/state/BLOCKERS.md`, `.agents/state/CURRENT.md`.

This document contains no secret values, credentials, or customer PII; it names environment variables (`IDENTITY_PEPPER`, `JWT_SECRET`) and schema/code identifiers only.

---

## 1. Executive Summary & Why Auto-Match Was Deferred

PR #7 (`PR_DISPOSITION.md` lines 19 and 60–70) contained two distinct mechanisms to connect a renter portal account (`User` with `role = 'RENTER'`) to agency `Customer` records and the global `RenterIdentity` trust network:

1. **Staff-issued single-use `CustomerInvite` claim flow** — **already ported and merged** in PR #52 (`a556bd0`) and PR #58 (`325a7c8`). Agency staff explicitly mint a 32-byte random single-use token for a specific `Customer` row; the renter claims it in `/portal` to set `Customer.userId`.
2. **Self-service `verify-identity` auto-match flow** — **intentionally deferred**. Allowing a newly registered `RENTER` user to submit a CIN or passport number and automatically bind `User.renterIdentityId` and/or `Customer.userId` across agencies without strong proofing creates severe account-takeover, identity-enumeration, and cross-agency privacy hazards—especially because Moroccan CIN numbers are low-entropy and routinely shared on paper contracts, photocopies, and WhatsApp threads.

This document specifies the target design required before any auto-match / `verify-identity` implementation may enter `P2-03` or pilot acceptance (`P3-02`).

---

## 2. Current State — Verified From Code

Every claim below is verified directly against the current worktree.

### 2.1 `CustomerInvite` Slice (Merged: PR #52 + PR #58)

- **Schema (`backend/prisma/schema.prisma`):**
  - `Customer` (lines 478–511) has `agencyId`, `identityType` (default `"CIN"`), `identityNumber`, `@@unique([agencyId, identityNumber])`, `renterIdentityId String?`, and `userId String?` (`onDelete: SetNull`, indexed at line 510).
  - `CustomerInvite` (lines 521–541) stores `id`, `tokenHash` (`@unique`), `status` (`PENDING`, `CONSUMED`, `REVOKED`, `EXPIRED`), `expiresAt`, `consumedAt`, `createdByUserId`, `consumedByUserId`, `agencyId` (FK `onDelete: Cascade`), and `customerId` (FK `onDelete: Cascade`).
  - `User` (lines 86–126) carries `renterIdentityId String?` (lines 113–114, `onDelete: SetNull`, **not `@unique`**), `qrHash String? @unique` (line 93), `isVerified Boolean @default(false)` (line 94), and `tokenVersion Int @default(0)` (line 98).
- **Token hashing (`backend/src/common/customer-invite-token.ts`):**
  - `hashCustomerInviteToken(rawToken)` (lines 10–12) trims `rawToken` and returns `SHA-256` hex digest. Plaintext tokens are never persisted.
- **Agency invite issuance (`backend/src/customers/customers.controller.ts`, `customers.service.ts`):**
  - `POST /customers/:id/invite` (`customers.controller.ts:108-112`) is guarded by `@UseGuards(AuthGuard, CapabilitiesGuard)` and `@RequireCapabilities('customer.manage')`.
  - `CustomersService.createInvite` (`customers.service.ts:271-319`) scopes customer lookup to `{ id: customerId, agencyId }` (returns `NotFoundException` 404 cross-tenant), rejects already-linked customers (`customer.userId` non-null → 409 `ConflictException`), revokes any prior `PENDING` unconsumed invites inside `prisma.$transaction`, creates a new `CustomerInvite` with `randomBytes(32).toString('hex')` hashed via `hashCustomerInviteToken` and `INVITE_WINDOW_MS` (14 days), writes `AuditLog` (`CREATE_CUSTOMER_INVITE`, entity `CUSTOMER`), and returns plaintext `token` once.
- **Renter invite claim (`backend/src/portal/portal.controller.ts`, `portal.service.ts`, `dto/claim-invite.dto.ts`):**
  - `POST /portal/claim-invite` (`portal.controller.ts:133-136`) is guarded by `@UseGuards(AuthGuard, RenterGuard)` (`portal.controller.ts:34`), taking `ClaimInviteDto` (`token`, `@MaxLength(128)` in `backend/src/portal/dto/claim-invite.dto.ts:3-8`).
  - `PortalService.claimInvite` (`portal.service.ts:239-306`) looks up `CustomerInvite` by `hashCustomerInviteToken(token)`, verifies `status === 'PENDING'`, `consumedAt === null`, and `invite.agencyId === invite.customer.agencyId` (else 404), flips expired tokens to `EXPIRED` and throws 404, rejects `invite.customer.userId && invite.customer.userId !== userId` with 409 `ConflictException`, and in `$transaction` sets `Customer.userId = userId` (plus `Customer.renterIdentityId = caller.renterIdentityId` **only** when `!invite.customer.renterIdentityId && caller?.renterIdentityId`), and transitions `CustomerInvite` to `CONSUMED` with `consumedAt` and `consumedByUserId`.
- **Frontend consumers:**
  - `frontend/src/app/(owner)/dashboard/customers/[id]/VaultAccessPanel.tsx` (lines 60–181, 202–272) creates/re-issues invites via `POST /customers/:id/invite`, formats `/portal?inviteToken=...`, and keys vault consent checks on `linkedRenterUserId` (with a legacy `localStorage` fallback carrying an in-person verification warning).
  - `frontend/src/app/(renter)/portal/ClaimInviteCard.tsx` (lines 48–153) reads `?inviteToken=`, requires explicit submit to `POST /portal/claim-invite`, and maps 404/409 uniformly.

### 2.2 Global Identity Resolution (`backend/src/trust/trust.service.ts` & `trust.controller.ts`)

- **Keyed identity hashing (`backend/src/trust/trust.service.ts:33-63`):**
  - `pepper` getter (lines 33–42) reads `process.env.IDENTITY_PEPPER` and throws on missing/whitespace-only values (fail-fast).
  - `normalize(type, number)` (lines 44–48) uppercases `type` (default `'CIN'`), strips `[^A-Z0-9]` from uppercased `number`, and produces `${t}:${n}`.
  - `hashIdentity(type, number)` (lines 50–57) computes `HMAC-SHA256(pepper, normalize(type, number))` as a 64-char hex digest. Pinned by golden-value unit tests in `backend/src/trust/trust.identity.spec.ts:29-61`.
  - `mask(number)` (lines 59–63) produces masked display strings (e.g. `K••••42`).
- **`resolveIdentityForCustomer` (`backend/src/trust/trust.service.ts:67-101`):**
  - Given a tenant `Customer` (`{ id, identityType, identityNumber, renterIdentityId? }`), if `customer.renterIdentityId` is set and resolves via `renterIdentity.findUnique`, it returns that row immediately (note: does **not** re-check `identityHash` if `Customer.identityNumber` was later edited via `CustomersService.update`).
  - Otherwise it computes `identityHash = this.hashIdentity(customer.identityType, customer.identityNumber)`, looks up `renterIdentity.findUnique({ where: { identityHash } })`, creates a `RenterIdentity` row if absent (`identityHash`, `identityType`, `identityMasked`), and updates `Customer.renterIdentityId = identity.id`.
  - Note: `findUnique` → `create` is **not** wrapped in an upsert/catch-`P2002`, so concurrent first-time `assess`/`blockingFlagForCustomer` calls for the same new identity can race.
- **Trust endpoints (`backend/src/trust/trust.controller.ts`):**
  - `POST /trust/assess`, `POST /trust/reviews`, `GET /trust/blacklist` require `@RequireCapabilities('trust.report')`; `POST /trust/blacklist` and `PATCH /trust/blacklist/:id/lift` require `@Roles('MANAGER', 'OWNER')`; `POST /trust/backfill` requires `@Roles('ROOT_ADMIN')`.
  - `TrustModule` (`backend/src/trust/trust.module.ts:8-14`) is `@Global()` and exports `TrustService`.

### 2.3 Portal & Consent Vault Flows (`backend/src/portal/*`, `backend/src/consent/*`, `backend/src/users/*`)

- **Three strictly separated data stores (`backend/prisma/schema.prisma:478-805`):**
  1. **Agency-owned CRM store:** `Customer` + `CustomerDocument` (lines 478–550), scoped by `agencyId`, readable by agency staff with `customer.view` (`CustomersController`).
  2. **Cross-tenant Trust Network:** `RenterIdentity` + `RenterReview` + `BlacklistEntry` (lines 656–724), intentionally non-agency-scoped, keyed on `identityHash`, storing no raw CIN/passport numbers.
  3. **Renter-owned Global Vault:** `RenterDocument` (lines 782–805, `ownerUserId`, `type` in `RENTER_DOCUMENT_TYPES = ['CIN_FRONT', 'CIN_BACK', 'DRIVING_LICENSE', 'PASSPORT']` per `backend/src/portal/dto/create-renter-document.dto.ts:9-14`) governed by `ConsentGrant` (lines 731–754).
- **Renter Portal (`backend/src/portal/portal.controller.ts` & `portal.service.ts`):**
  - Class-level `@UseGuards(AuthGuard, RenterGuard)` (`portal.controller.ts:34`). `RenterGuard` (`backend/src/portal/guards/renter.guard.ts:20-31`) permits `user.role === 'RENTER' || user.role === 'ROOT_ADMIN'`.
  - `GET /portal/me` (`portal.service.ts:41-80`) returns the user's profile (`id`, `email`, `name`, `role`, `trustScore`, `isVerified`, `qrHash`, `createdAt`, `renterIdentityId`) plus `trustSummary` (`linked: false` or `{ linked: true, globalScore, reviewCount, riskLevel }`). **Important:** when `User.renterIdentityId` is populated, `GET /portal/me` exposes `riskLevel`, `globalScore`, and `reviewCount` to the authenticated user.
  - `POST /portal/trust-qr` (`portal.controller.ts:55-59`) calls `UsersService.generateTrustQr(user.id)` (`backend/src/users/users.service.ts:38-50`), minting a 32-byte random hex `qrHash` (never derived from user PII) and returning `{ qrHash }`.
  - `GET /portal/documents`, `POST /portal/documents`, `GET /portal/documents/:id/download-url` (`portal.controller.ts:61-95`, `portal.service.ts:88-173`) manage files under `renter-documents/${userId}/${uuid}-${sanitizedFilename}` in `VaultStorageService` (private `vault-files` bucket).
  - `GET /portal/bookings` (`portal.service.ts:176-198`) currently filters `where: { renterId: userId }`, whereas `BookingsService.create` (`backend/src/bookings/bookings.service.ts:192-206`) creates bookings with `customerId` and does **not** populate `Booking.renterId` (unlike `GuardianService`, which matches `{ booking: { renterId: userId } }` OR `{ booking: { renterId: null, customer: { userId } } }` in `backend/src/guardian/guardian.service.ts:235-236`).
  - `GET /portal/consent`, `POST /portal/consent/:id/approve`, `POST /portal/consent/:id/revoke` delegate to `ConsentService` keyed on `user.id`.
- **Agency Consent Flows (`backend/src/consent/consent.controller.ts` & `consent.service.ts`):**
  - `@UseGuards(AuthGuard, CapabilitiesGuard)` with `@RequireCapabilities('customer.view')` on all routes (`consent.controller.ts:15-46`).
  - `POST /agency/consent/request` (`consent.service.ts:57-124`, `dto/consent.dto.ts:28-41`) resolves a target `User` by `qrHash` or `renterUserId`, verifies `renter.role === 'RENTER'` (else 404 to prevent non-renter enumeration), rejects duplicate `PENDING` or active `APPROVED` grants with identical normalized `scope` (409), creates `ConsentGrant` (`status: 'PENDING'`), and writes a `CONSENT_REQUESTED` `Notification`.
  - `GET /agency/consent/documents/:renterUserId` (`consent.service.ts:135-181`) and `GET /agency/consent/documents/:renterUserId/:documentId/download-url` (`consent.service.ts:192-226`) enforce **the consent invariant**: an `APPROVED` grant with `revokedAt: null` and `expiresAt > now` must exist for `(agencyId, renterUserId)` (else 403 `ForbiddenException`), and `RenterDocument` queries push `type: { in: grant.scope }` into the database `WHERE` clause. `APPROVAL_WINDOW_MS` is 7 days; an hourly `@Cron` (`expireDueGrants`, lines 343–356) flips expired grants to `EXPIRED`.
  - `UsersService.verifyRenter(userId, trustScore)` (`backend/src/users/users.service.ts:55-63`) exists as a service helper setting `isVerified: true` and `trustScore` (with no controller route).

### 2.4 Auth, Audit, Account Lifecycle & RLS Facts Relevant to Auto-Match

- **Auth & session revocation (`backend/src/auth/auth.guard.ts`, `auth.service.ts`):**
  - `AuthGuard` (`auth.guard.ts:66-83`) verifies JWTs (7-day TTL, `infinity_token` cookie or `Authorization: Bearer`) and enforces `User.tokenVersion` (`tv` claim) against the DB before the `ROOT_ADMIN` bypass (`auth.guard.ts:91`). Email verification (`isVerified === false` → 403 `EMAIL_VERIFICATION_REQUIRED`, lines 101–124) is enforced unless `@AllowUnverified()` is present.
  - `UsersService` / `AuthService.register` allows public self-signup with `role` in `['OWNER', 'AGENT', 'RENTER']` (`backend/src/auth/dto/auth.dto.ts:36-38`).
  - **Impersonation gap:** `RenterGuard` admits `ROOT_ADMIN` (`renter.guard.ts:26`), and `ForensicService` (`docs/operations/P1-04_MFA_DESIGN.md:115-147`) mints impersonation tokens carrying `isImpersonated: true, impersonatorId`. Nothing in `PortalController` currently rejects `isImpersonated`.
- **Account deletion scrub (`backend/src/auth/auth.service.ts:529-656`):**
  - `deleteAccount` revokes `ConsentGrant`s, deletes `RenterDocument` rows, sets `qrHash: null`, scrubs `name`/`email`/`password`, and bumps `tokenVersion`. However, it **does not clear `User.renterIdentityId`**, **does not unlink `Customer.userId`**, and **does not remove stored files via `VaultStorageService`**.
- **AuditLog tenant constraint (`backend/prisma/schema.prisma:292-307`, `backend/src/audit-logs/audit-logs.service.ts:9-33`):**
  - `AuditLog.agencyId` is **required (`String`, non-null FK to `Agency`)**. Agency-less users (such as `RENTER` or `ROOT_ADMIN`) cannot write to `AuditLog` today (`AuthService.logout` at `auth.service.ts:471` skips `AuditLogsService.log` when `!updated.agencyId`).
  - `scrubAuditState` (`backend/src/common/redaction.ts:101-167`) recursively drops keys containing `hash`, `token`, `identitynumber`, `passport`, `email`, `phone`, `name`, etc.
- **No live OCR/KYC provider (`backend/src/ai-vision/ai-vision.service.ts`):**
  - `AiVisionService` is a vehicle-damage simulation scaffold (`AI_VISION_MODE=disabled` in hosted production stages; throws on `simulation` in hosted `NODE_ENV=production` per lines 21–32). No ID-document OCR or KYC provider exists.
- **Database & RLS posture (`docs/operations/P1-01_PROVENANCE_AUDIT_2026-12-08.md`, `BLOCKERS.md` B-010):**
  - Supabase production PostgreSQL 17 (`carhubos`) had 41 `public` tables at the 2026-12-08 P1-01 audit (plus `CustomerInvite` added in `20261208120000_add_customer_invite`): the 8 tables in `20261111190000_private_feature_tables_rls/migration.sql` and `CustomerInvite` (`20261208120000_add_customer_invite/migration.sql:42-56`) enable RLS and `REVOKE ALL PRIVILEGES` from `PUBLIC`, `anon`, and `authenticated`.
  - `User`, `Customer`, `RenterIdentity`, `RenterReview`, `BlacklistEntry`, `ConsentGrant`, `RenterDocument`, and `AuditLog` currently have **RLS disabled** (tracked under `B-010` / `P1-05`), though `anon` and `authenticated` currently hold zero `public` table grants.

---

## 3. Problem Statement: What Auto-Match Must Solve (and Must Not Break)

`CustomerInvite` solves the **agency-first** path: a renter walks into Agency A, Agency A creates a `Customer`, mints a one-time link, and the renter claims it.

The deferred auto-match (`verify-identity`) flow targets the **renter-first / cross-agency** cases:

1. **Renter pre-verification:** A `RENTER` signs up on `/portal`, verifies their CIN or Passport once, receives their `User.renterIdentityId` link (and `RenterDocument` vault readiness), and arrives at Agency B with a Trust Vault QR (`qrHash`) or verified identity.
2. **Retroactive / multi-agency record linking:** A renter who already rented from Agency A (so Agency A holds a `Customer` row with `identityNumber`, `phone`, `email`, and `renterIdentityId`, but `userId = null`) signs up independently for `/portal` without an invite link and needs a safe way to discover/connect their account—without letting an attacker hijack another person's `Customer` records or discover who rented where.

**Core design rule:** Linking `User` → `RenterIdentity` (global trust identity claim) and linking `Customer.userId` → `User` (agency CRM record linkage) are **two separate trust boundaries**. Proving you know a CIN string does **not** prove you own that CIN or the agency relationships tied to it.

---

## 4. Proofing-Strength Options for CIN / Passport Verification

We evaluate three proofing models for Moroccan CIN (`CIN`) and international passports (`PASSPORT`), matching `IDENTITY_TYPES` in `backend/src/customers/dto/customers.dto.ts:18`:

| Dimension | Option A: Number-Only Self-Attestation | Option B: Document Upload + Review / OCR | Option C: Agency-Confirmed / Counter + Second-Factor Proofing |
|---|---|---|---|
| **Mechanism** | Renter submits `{ identityType, identityNumber }`. Server hashes via `TrustService.hashIdentity` and links `User.renterIdentityId` (+ auto-links `Customer.userId`). | Renter uploads `CIN_FRONT` + `CIN_BACK` (or `PASSPORT`) into `RenterDocument` (plus optional selfie/liveness), submits `{ identityType, identityNumber }`; reviewer or approved KYC/OCR service validates document image matches claimed number & user. | Two paths: (C1) **Desk-confirmed** (`POST /customers/:id/invite` or staff counter confirmation while inspecting physical ID), or (C2) **Renter-initiated claim + challenge** (renter submits ID + matches a masked agency-held contact factor via OTP or awaits agency approval). |
| **Assurance Level** | **IAL1-Weak (Unacceptable alone)** — proves knowledge of a string only. | **IAL2 (Strong)** — proves possession of physical/imaged document; with selfie/liveness or human check, resists leaked-number reuse. | **IAL2 (Strong for linked agency)** — ties physical ID check at rental counter or verified phone/email OTP to the specific `Customer` row. |
| **Leaked-CIN Takeover Risk** | **Critical.** Any leaked contract, WhatsApp photo, or hotel scan gives full ATO over `Customer.userId` and `RenterIdentity`. | **Low–Medium** (Low with live capture/human check; Medium if static uploaded scan from a leak is accepted without liveness). | **Low.** Attacker with leaked CIN lacks physical presence at counter, lacks invite token, and lacks victim's phone/email OTP. |
| **UX Friction** | Very low (10 seconds). | Medium (photo upload + review latency unless synchronous KYC vendor). | Low at counter (`CustomerInvite` already exists); medium remotely (OTP or agency queue). |
| **Ops / Vendor / Legal Dependencies** | None, except legal privacy review (`B-004`). | Requires `B-004` retention/CNDP approval for ID scans, AV/storage hygiene (`P2-04` pattern), and either ops staff queue or `B-005` KYC vendor (no OCR exists in `AiVisionService` today). | Uses existing `CustomerInvite` + `ConsentGrant` + `B-005` email/SMS/WhatsApp OTP (only after `B-005` sender approval; recall `B-012` Twilio mock hazard). |
| **Pilot Phase Fit** | **Rejected for `Customer.userId` linking.** Acceptable only as an unverified draft claim (`UNVERIFIED`) that grants zero cross-agency access. | **Recommended for global `RenterIdentity` proofing** (initially manual `ROOT_ADMIN` / ops review of `RenterDocument` using existing `VaultStorageService`, later KYC vendor in Phase 4+). | **Recommended for agency `Customer.userId` linking** (desk `CustomerInvite` already live; add renter-initiated agency-confirmed link proposal + optional OTP challenge once `B-005` channel is live). |

### Recommended Hybrid Proofing Architecture

Adopt explicit proofing tiers on `User` and `CustomerLinkProposal`:

- **`NONE`**: No identity claimed.
- **`SELF_DECLARED` (Option A — staging/draft only):** Renter entered `{ identityType, identityNumber }`. **Never** sets `User.renterIdentityId` to a verified link, **never** returns `trustSummary` history (`globalScore`, `reviewCount`, `riskLevel`), and **never** writes `Customer.userId`. It only creates an `IdentityVerificationClaim` awaiting Option B or Option C upgrade.
- **`AGENCY_CONFIRMED` (Option C):** Established when either (a) the renter redeems a staff-minted `CustomerInvite` (`POST /portal/claim-invite`) *and* the agency confirms the identity match (or the invite was minted from a verified `Customer` row), or (b) the renter submits a claim for a specific agency/booking and an authorized staff member (`customer.manage`) physically verifies the ID and approves the `CustomerLinkProposal`. Grants `Customer.userId` for **that agency only**; promotes `User.renterIdentityId` once verified.
- **`DOCUMENT_VERIFIED` (Option B):** Renter has uploaded required `RenterDocument` files (`CIN_FRONT` + `CIN_BACK`, or `PASSPORT`) and passed verification (human verifier queue in Phase 2/3, or approved KYC/OCR subprocessor in Phase 4+). Sets `User.renterIdentityId` globally and enables **consented** `CustomerLinkProposal` discovery/confirmation.

---

## 5. Privacy and Consent Implications

### 5.1 Preserving the Three-Store Boundary

Auto-match must uphold the existing invariants in `backend/prisma/schema.prisma:650-805` and `backend/src/consent/consent.service.ts:126-181`:

1. **`Customer.userId` ≠ `ConsentGrant`:** Even when a `Customer` row is linked to `User.id` via invite or verified auto-match, the agency **still cannot read `RenterDocument` files** until the agency calls `POST /agency/consent/request`, receives an `APPROVED` `ConsentGrant` from that renter, and queries within `grant.scope` and `expiresAt > now`.
2. **Global `RenterIdentity` ≠ cross-agency `Customer` list:** Linking `User.renterIdentityId` lets the renter see **their own** aggregate trust status in `GET /portal/me` (`trustSummary`) *only after IAL2 proofing*, and lets `CustomerInvite` propagate `renterIdentityId` when claiming (`portal.service.ts:283-285`). It must **never** expose to Agency B which other agencies (`Agency A`) have `Customer` rows for that `RenterIdentity`, nor expose Agency A's `Customer` PII to the renter unless that specific agency link is confirmed.
3. **Silent `Customer.userId` population leaks portal membership to agencies:** Today in `VaultAccessPanel.tsx:78-102`, as soon as `Customer.userId` is set, the agency's customer detail page renders `linkedRenterUserId` and queries `GET /agency/consent/documents/:renterUserId`. If auto-match silently wrote `Customer.userId` on every agency's `Customer` row matching a CIN, Agency B (whom the renter visited 2 years ago) would suddenly learn the renter's `User.id` and could spam `POST /agency/consent/request` notifications to the renter.
   - **Rule:** Auto-match must use an explicit **`CustomerLinkProposal`** (opt-in per agency/renter or triggered during an active rental/invite/check-in), never a silent fan-out update of `Customer.userId` across all historical agencies.

### 5.2 Moroccan Law 09-08 (CNDP) & Blocker `B-004` Alignment

- **Data minimization:** `IdentityVerificationClaim` must store `identityHash` (`HMAC-SHA256`), `identityType`, and `identityMasked` (`TrustService.mask`)—**never** plaintext `identityNumber` on `User`, `RenterIdentity`, or long-lived verification logs. (If human ops review compares the uploaded `RenterDocument` image against the claimed number during Option B review, either compare against the `RenterDocument` image directly or store the number only transiently / encrypted-at-rest and purge immediately upon decision—or better, let the reviewer read the number from the `RenterDocument` image and verify `hashIdentity(type, reviewerEnteredNumber) === claim.identityHash`!). That zero-plaintext verification trick means raw CIN never needs to be stored in `IdentityVerificationClaim` at all.
- **Explicit purpose & notice:** Before submitting CIN/Passport verification in `/portal`, the UI must present the `P2-01` / PR #22 legal notice explaining cross-agency Trust Network hashing vs consent-gated document sharing (`RenterDocument`).
- **Right to Erasure (`AuthService.deleteAccount`, `backend/src/auth/auth.service.ts:529-656`):**
  - Currently `deleteAccount` scrubs `User` PII, deletes `RenterDocument` metadata (note: `VaultStorageService.remove` gap must also be closed), revokes `ConsentGrant`s, and bumps `tokenVersion`, **but leaves `User.renterIdentityId` and `Customer.userId` intact**.
  - On account deletion, `deleteAccount` **must** also set `User.renterIdentityId = null`, cancel/expire open `IdentityVerificationClaim` and `CustomerLinkProposal` rows, and set `Customer.userId = null` on linked `Customer` rows (while preserving `Customer.renterIdentityId`, `RenterIdentity`, `RenterReview`, and `BlacklistEntry` in anonymized hashed form per `schema.prisma:688-715` so network blacklist integrity is not defeated by account deletion).

---

## 6. Token, Session, and Credential Binding

1. **Email verification prerequisite (`AuthGuard`):**
   - `verify-identity` endpoints under `/portal/identity/*` must **not** carry `@AllowUnverified()`. A newly registered user with `isVerified = false` is blocked with 403 `EMAIL_VERIFICATION_REQUIRED` (`auth.guard.ts:116-123`).
2. **Revocation (`tokenVersion` / `tv`):**
   - When an identity verification succeeds or is revoked/reassigned, or when `deleteAccount` runs, rely on `AuthGuard`'s `User.tokenVersion` check (`auth.guard.ts:66-83`). No identity claim token or verification state is cached in JWT claims (`RolesGuard`/`AuthGuard` must read DB state for identity verification status, never trust a static JWT flag).
3. **Impersonation exclusion (`ROOT_ADMIN` / `isImpersonated`):**
   - `RenterGuard` (`backend/src/portal/guards/renter.guard.ts:26`) permits `ROOT_ADMIN`, and `ForensicService` (`P1-04_MFA_DESIGN.md:115-147`) issues impersonation JWTs (`isImpersonated: true`).
   - All identity-verification and link-confirmation endpoints (`/portal/identity/*`, `/portal/claim-invite`) **must explicitly reject `user.isImpersonated === true` and `user.role !== 'RENTER'`** with `403 ForbiddenException` (`IMPERSONATION_NOT_ALLOWED_FOR_IDENTITY_ACTION`). Support staff must never bind or confirm a renter's national ID on their behalf.
4. **Step-up / Session binding for sensitive identity mutations:**
   - Submitting or changing a verified identity or confirming a cross-agency `CustomerLinkProposal` should require either recent authentication (`iat` within 15 minutes) or current password re-confirmation (and TOTP step-up once `P1-04` lands), preventing a stolen unlocked browser session or XSS-triggered action from silently rebinding a renter's identity.
5. **Independence from `qrHash` and `CustomerInvite.tokenHash`:**
   - `User.qrHash` (`users.service.ts:44`) remains purely random (`randomBytes(32).toString('hex')`) and **must never** be derived from `identityHash` or `renterIdentityId`.
   - When a renter uses `POST /portal/claim-invite`:
     - If `caller.renterIdentityId` is already `DOCUMENT_VERIFIED` **and** `customer.renterIdentityId` is already set to a **different** `RenterIdentity.id`, `claimInvite` must **refuse** with `409 ConflictException` (preventing cross-identity hijacking via a mis-issued or forwarded invite link) and log an anomaly.
     - If `customer.renterIdentityId` is null and `customer.identityNumber` hashes to a different `identityHash` than the caller's verified `renterIdentityId`, refuse rather than silently merging two identities.
6. **Challenge tokens (if Option C2 phone/email OTP is enabled):**
   - Any challenge OTP/token must be `crypto.randomInt` / `randomBytes`, bound to `(claimId, userId, channel, targetHash)`, stored **only as SHA-256 hash** (same precedent as `customer-invite-token.ts`), single-use, short-lived (10 minutes), max 5 attempts before invalidation.

---

## 7. Abuse Cases & Mitigations

| Abuse Case | Attack Vector | Impact | Mandatory Mitigation |
|---|---|---|---|
| **1. Identity Enumeration (Online Probing)** | Attacker registers `RENTER` accounts and submits candidate CINs (`A100001`, `A100002`, ...) to `verify-identity`, checking if response is `200`, `409 Already claimed`, or `trustSummary` changes (`reviewCount > 0`, `riskLevel: CRITICAL`). | Reveals whether a citizen has rented cars, has a portal account, or is blacklisted. | 1) Always return uniform `202 Accepted` (`{ status: 'PENDING_VERIFICATION' }`) on submission—never `409` or `404` based on whether `RenterIdentity` or `User` exists.<br>2) Never reveal `trustSummary` or `CustomerLinkProposal` count before IAL2 proofing succeeds.<br>3) Enforce strict rate limits: max 3 verification submissions per user/24h and max 5 per IP/hour (via shared throttler per `P1-07`). |
| **2. Account Takeover / Record Hijack via Leaked CIN** | Attacker obtains victim's CIN from a paper rental contract, hotel check-in, or leaked photo, registers a fresh `RENTER` email, and runs `verify-identity` to claim `RenterIdentity` and auto-link victim's `Customer` rows. | Attacker reads victim's bookings/contracts/Guardian reports, receives `ConsentGrant` requests meant for victim, and blocks victim from claiming their own `RenterIdentity`. | 1) **Ban number-only auto-linking.** Require `IAL2` (`DOCUMENT_VERIFIED` via physical doc upload + verification, or `AGENCY_CONFIRMED` via counter inspection / invite / verified contact OTP).<br>2) `User.renterIdentityId` has a single active verified owner (`@unique` for non-deleted/active users); if another verified account already holds it, reject uniformly after proofing and open a disputed-identity support review (`ROOT_ADMIN`), never silently transfer.<br>3) Confirming a `CustomerLinkProposal` requires victim's agency-recorded contact factor or explicit agency confirmation. |
| **3. Cross-Agency Leakage** | (a) Agency A enters a real victim's CIN into a dummy `Customer` row to resolve `renterUserId` or probe portal history.<br>(b) Auto-match exposes Agency A's name/history to Agency B or to an unconfirmed renter. | Agency A discovers a renter's `User.id` and sends `ConsentGrant` phishing requests; or Agency B infers renter's prior agencies. | 1) Never expose `Customer.userId` to Agency B until a `CustomerLinkProposal` is confirmed for Agency B (or `CustomerInvite` was issued by Agency B).<br>2) Keep `ConsentService.requestGrant` keyed on `qrHash` (presented in person by renter) or `renterUserId` **only** for `Customer` rows already linked in that agency (`agencyId` scoped).<br>3) `TrustService.assess` continues returning only masked identity + network risk/reviews/flags (`agencyName`, `city`), never `User.id` or other agencies' `Customer` PII. |
| **4. Blacklist / Trust-Score Evasion (Sybil)** | A blacklisted renter deletes their `RENTER` account (`deleteAccount`) or creates a second `RENTER` account with a slightly formatted CIN (`ab-123 456` vs `AB123456`) or a second passport to get a clean `UNKNOWN` identity. | Bypassing `CRITICAL`/`HIGH` blacklist hard-locks (`BookingsService.create`, `trust.service.ts:312-328`). | 1) `TrustService.normalize` already folds case/punctuation (`AB123456`).<br>2) `RenterIdentity`, `RenterReview`, and `BlacklistEntry` are **never** deleted on `deleteAccount`; agency `Customer.renterIdentityId` stays linked to the `RenterIdentity` created from the agency's physical ID check.<br>3) Enforce one active verified `User` per `RenterIdentity` (`@unique`); on `CustomerInvite` claim, verify no conflicting verified `RenterIdentity` exists. |
| **5. Low-Entropy CIN Brute Force** | Moroccan CINs have ~1–2 letters + 4–6 digits (~10^7–10^8 space). Even though `IDENTITY_PEPPER` defeats offline DB rainbow tables, an online endpoint could brute-force hashes. | Discovering valid `RenterIdentity` hashes or matching `Customer` rows. | 1) Strict per-user lifetime attempt cap (e.g., 3 active/failed claims before manual unlock) and IP rate limit (`P1-07` shared Redis/DB store, not in-memory only).<br>2) Zero-oracle uniform responses (`202 Accepted`) + alert on repeated failed claims (`P1-06`). |
| **6. Staff CIN Typo Collision** | Agency staff mistypes one digit of Customer X's CIN into Customer Y's row (`CustomersService.update` today does **not** re-run `resolveIdentityForCustomer` when `identityNumber` changes!). | `Customer.renterIdentityId` stays pinned to the wrong `RenterIdentity`, or auto-match offers Customer X's record to Renter Y. | 1) Update `CustomersService.update` (in implementation PR) to re-resolve or flag `renterIdentityId` when `identityType`/`identityNumber` changes on an unlinked customer (and reject/require unlink if `Customer.userId` is already verified against a different `identityHash`).<br>2) `CustomerLinkProposal` matches must compare both `identityHash` and secondary corroboration (e.g., masked name/phone check or agency confirmation). |

---

## 8. Proposed API Contract

All endpoints require `AuthGuard` (valid JWT + `tokenVersion` check + `isVerified = true`) and are covered by `ThrottlerGuard`. None may carry `@AllowUnverified()`.

### 8.1 Renter Portal Endpoints (`backend/src/portal/portal.controller.ts`)

Guards: `@UseGuards(AuthGuard, RenterGuard)` plus service-level assertion `user.role === 'RENTER' && !user.isImpersonated`.

1. **`POST /portal/identity/verify-claim`** (replaces PR #7's naive `POST /portal/verify-identity`)
   - **Rate limit:** `@Throttle({ default: { limit: 3, ttl: 86_400_000 } })` (shared store per `P1-07`) + global IP throttle.
   - **DTO (`VerifyIdentityClaimDto`):**
     - `identityType`: `@IsIn(['CIN', 'PASSPORT'])` (reuse `IDENTITY_TYPES` from `customers.dto.ts`)
     - `identityNumber`: `@IsString() @IsNotEmpty() @MinLength(4) @MaxLength(32) @Matches(/^[A-Za-z0-9\s-]+$/)`
     - `method`: `@IsIn(['DOCUMENT_UPLOAD', 'AGENCY_CONFIRMATION'])` (never `'NUMBER_ONLY'` in production)
     - `documentIds`: `@IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @IsString({ each: true })` (required when `method === 'DOCUMENT_UPLOAD'`; must belong to `ownerUserId === user.id` and match `identityType` → `['CIN_FRONT', 'CIN_BACK']` or `['PASSPORT']`)
     - `agencyHintId` / `bookingRef`: optional `@IsString()` (used only when `method === 'AGENCY_CONFIRMATION'` to route a `CustomerLinkProposal` to a specific agency without exposing other agencies)
     - `password`: `@IsString() @IsNotEmpty()` (step-up confirmation until `P1-04` TOTP step-up exists)
   - **Behavior:**
     - Computes `identityHash = TrustService.hashIdentity(type, number)` in memory; discards raw `identityNumber` immediately after hashing (never persisted in DB, logs, or audit snapshots).
     - Rejects with `409` only if **this caller** (`user.id`) already has an active `APPROVED` verified identity (`IDENTITY_ALREADY_VERIFIED`) or already has an open `PENDING` claim.
     - Creates `IdentityVerificationClaim` (`status: 'PENDING_REVIEW'` or `'PENDING_AGENCY_CONFIRMATION'`, `expiresAt: now + 7d`).
     - Returns uniform **`202 Accepted`**:
       ```json
       {
         "claimId": "uuid",
         "status": "PENDING_REVIEW",
         "method": "DOCUMENT_UPLOAD",
         "identityType": "CIN",
         "identityMasked": "A••••56",
         "expiresAt": "2026-12-15T17:00:00.000Z"
       }
       ```
     - **Anti-enumeration guarantee:** Does **not** disclose whether `identityHash` exists in `RenterIdentity`, whether another `User` holds it, or how many `Customer` rows match.

2. **`GET /portal/identity/status`**
   - **Response (`200 OK`):**
     ```json
     {
       "verificationStatus": "UNVERIFIED | PENDING | VERIFIED | DISPUTED",
       "assuranceLevel": "NONE | AGENCY_CONFIRMED | DOCUMENT_VERIFIED",
       "identityMasked": "A••••56",
       "identityType": "CIN",
       "verifiedAt": "2026-12-08T17:00:00.000Z",
       "activeClaim": { "id": "uuid", "status": "PENDING_REVIEW", "method": "DOCUMENT_UPLOAD", "expiresAt": "..." },
       "pendingLinkProposals": [
         { "proposalId": "uuid", "agencyId": "uuid", "agencyName": "Atlas Cars", "proposedBy": "AGENCY | SYSTEM_MATCH", "expiresAt": "..." }
       ]
     }
     ```
   - Note: `pendingLinkProposals` are only created/surfaced **after** the user reaches `VERIFIED` (`IAL2`) or when an agency explicitly initiates a proposal for a verified identity—never on unverified claims.

3. **`POST /portal/identity/link-proposals/:proposalId/confirm`** and **`POST /portal/identity/link-proposals/:proposalId/reject`**
   - Self-scoped on `user.id` (`404` if not owned by caller).
   - `confirm` sets `Customer.userId = user.id` (and `Customer.renterIdentityId` if missing and matching) inside `prisma.$transaction`, marks proposal `CONFIRMED`, and writes an `AuditLog` (`CONFIRM_CUSTOMER_LINK`) stamped with that agency's `agencyId`.

### 8.2 Agency Endpoints (`backend/src/customers/customers.controller.ts`)

Guards: `@UseGuards(AuthGuard, CapabilitiesGuard)` with `@RequireCapabilities('customer.manage')`, tenant-scoped strictly by `user.agencyId` from JWT (`404` cross-tenant).

1. **`POST /customers/:id/confirm-identity-link`** (Option C counter-confirmation)
   - Used when a renter with a `VERIFIED` (`IAL2`) portal account—or an active `IdentityVerificationClaim` with `AGENCY_CONFIRMATION`—presents their physical CIN/Passport at the agency counter.
   - Body: `{ claimId?: string, qrHash?: string, confirmPhysicalIdMatch: true }` (or initiates a `CustomerLinkProposal` for a verified `RenterIdentity` matching `Customer.identityNumber`).
   - Validates:
     - `Customer` belongs to `user.agencyId` (`404` otherwise).
     - `Customer.userId` is null (`409` if already linked to a different user).
     - Target `User` is `role === 'RENTER'`, `isVerified === true`, and target's `identityHash` equals `TrustService.hashIdentity(customer.identityType, customer.identityNumber)` (`409`/`400` on mismatch).
   - Writes `AuditLog` (`AGENCY_CONFIRM_CUSTOMER_LINK`, `agencyId = user.agencyId`, `actorId = user.id`).

### 8.3 Platform Reviewer Endpoints (Option B Manual Review — Phase 2/3)

Guards: `@UseGuards(AuthGuard, RolesGuard)` with `@Roles('ROOT_ADMIN')` (and platform capability `support.view` / `tenant.manage` once `CapabilitiesGuard` covers platform capabilities; never impersonated).

1. **`GET /saas-admin/identity-claims?status=PENDING_REVIEW`** — lists pending claims with masked identity only + signed short-lived view of the attached `RenterDocument`s (audited).
2. **`POST /saas-admin/identity-claims/:id/decide`**
   - Body: `{ decision: 'APPROVE' | 'REJECT', verifiedIdentityNumber?: string, reasonCode: string }`
   - On `APPROVE`: server computes `TrustService.hashIdentity(claim.identityType, verifiedIdentityNumber)` and asserts exact equality with `claim.identityHash` (proving the human reviewer independently read the `RenterDocument` scan and it matches the renter's claim).
   - Checks whether another active `User` already owns that `RenterIdentity`:
     - If **unclaimed**, upserts `RenterIdentity` by `identityHash`, atomically updates `User.renterIdentityId`, `User.identityVerificationStatus = 'VERIFIED'`, `User.identityAssuranceLevel = 'DOCUMENT_VERIFIED'`, `RenterDocument.verified = true`, and generates `CustomerLinkProposal`s (status `PENDING_RENTER_CONFIRMATION`) for unlinked `Customer` rows matching `identityHash`.
     - If **already claimed by another active `User`**, transitions claim to `DISPUTED` (does **not** overwrite the existing `User.renterIdentityId`) and alerts ops.

---

## 9. Data Model Changes (Proposed Prisma Additions)

All additions target `backend/prisma/schema.prisma` (to be introduced in a single serialized migration under `P2-03` after `P1-02`/`P1-03` rehearsal):

1. **`User` additions:**
   - Enforce **`renterIdentityId String? @unique`** (prevents two active accounts claiming the same `RenterIdentity`; requires pre-migration check + nulling on `deleteAccount`).
   - `identityVerificationStatus String @default("UNVERIFIED")` (`UNVERIFIED`, `PENDING`, `VERIFIED`, `DISPUTED`).
   - `identityAssuranceLevel String @default("NONE")` (`NONE`, `AGENCY_CONFIRMED`, `DOCUMENT_VERIFIED`).
   - `identityVerifiedAt DateTime?`

2. **New model `IdentityVerificationClaim`:**
   - `id String @id @default(uuid())`
   - `userId String` (FK `User`, `onDelete: Cascade`)
   - `identityHash String` (HMAC-SHA256 via `TrustService`, never plaintext number)
   - `identityType String` (`CIN`, `PASSPORT`)
   - `identityMasked String`
   - `method String` (`DOCUMENT_UPLOAD`, `AGENCY_CONFIRMATION`)
   - `status String @default("PENDING_REVIEW")` (`PENDING_REVIEW`, `PENDING_AGENCY_CONFIRMATION`, `APPROVED`, `REJECTED`, `DISPUTED`, `EXPIRED`, `CANCELLED`)
   - `documentIds String[]` (references caller's `RenterDocument.id`s)
   - `agencyHintId String?` (optional FK `Agency`, `onDelete: SetNull`)
   - `reviewedByUserId String?` (plain actor id, no FK, matching `CustomerInvite.createdByUserId` precedent)
   - `decisionReason String?`
   - `reviewedAt DateTime?`
   - `expiresAt DateTime`
   - `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt`
   - Indexes: `@@index([userId, status])`, `@@index([identityHash])`, `@@index([expiresAt])`.

3. **New model `CustomerLinkProposal`:**
   - `id String @id @default(uuid())`
   - `agencyId String` (FK `Agency`, `onDelete: Cascade`)
   - `customerId String` (FK `Customer`, `onDelete: Cascade`)
   - `userId String` (FK `User`, `onDelete: Cascade`)
   - `identityHash String`
   - `source String` (`AUTO_MATCH_VERIFIED`, `AGENCY_CONFIRMATION`)
   - `status String @default("PENDING_RENTER")` (`PENDING_RENTER`, `PENDING_AGENCY`, `CONFIRMED`, `REJECTED`, `EXPIRED`)
   - `confirmedAt DateTime?`
   - `expiresAt DateTime`
   - `createdAt DateTime @default(now())`
   - Constraints/Indexes: `@@unique([customerId, userId])`, `@@index([agencyId, status])`, `@@index([userId, status])`.

4. **Global / Renter Audit Trail (`IdentityAuditEvent` or nullable `AuditLog.agencyId`):**
   - Because `AuditLog.agencyId` (`backend/prisma/schema.prisma:303`) is currently a non-null FK to `Agency`, renter-initiated global identity claims have no `agencyId`.
   - **Recommended:** Add a dedicated `IdentityAuditEvent` table (`id`, `actorUserId`, `subjectUserId`, `agencyId String?`, `action`, `outcome`, `reasonCode`, `metadataJson`, `createdAt`) scrubbed by `scrubAuditState` (`backend/src/common/redaction.ts`), keeping agency ERP `AuditLog` semantics unchanged.

5. **`Booking` portal visibility alignment (no schema change required):**
   - `PortalService.bookings` (`backend/src/portal/portal.service.ts:176-178`) should query `where: { OR: [{ renterId: userId }, { customer: { userId } }] }` (matching `GuardianService`), **gated only on verified/confirmed `Customer.userId`**, so confirmed renters immediately see their agency bookings without changing `Booking.renterId` historical rows.

---

## 10. Migration and RLS Posture

Per `docs/progress/EXECUTION_BOARD.md` (Board rule 3), `ENVIRONMENT_PROVIDER_DATA_MATRIX.md` (lines 101–115), and `BLOCKERS.md` (`B-009`, `B-010`):

1. **Pre-migration data-quality audit (before adding `@unique` on `User.renterIdentityId`):**
   - Run read-only aggregate check (`COUNT(*)`, `GROUP BY "renterIdentityId" HAVING COUNT(*) > 1`) on staging/production during `P1-01` remainder to confirm zero duplicate `User.renterIdentityId` values exist before adding the unique constraint.
   - Use **expand / migrate / contract**:
     - Migration 1 (Expand): add nullable `User` verification columns, partial unique index `CREATE UNIQUE INDEX "User_renterIdentityId_key" ON "User"("renterIdentityId") WHERE "renterIdentityId" IS NOT NULL;` (or standard unique index after cleanup), and create `IdentityVerificationClaim`, `CustomerLinkProposal`, `IdentityAuditEvent`.
     - Migration 2 (optional cleanup, only if needed): drop deprecated paths after staging acceptance.
2. **PostgreSQL / Supabase RLS posture (`20261111190000` & `20261208120000` pattern):**
   - Every new table (`IdentityVerificationClaim`, `CustomerLinkProposal`, `IdentityAuditEvent`) **must** include in the same migration SQL:
     ```sql
     ALTER TABLE public."IdentityVerificationClaim" ENABLE ROW LEVEL SECURITY;
     REVOKE ALL PRIVILEGES ON TABLE public."IdentityVerificationClaim" FROM PUBLIC;
     -- REVOKE ALL ... FROM anon, authenticated (matching 20261208120000_add_customer_invite/migration.sql:44-56)
     ```
     (and identically for `CustomerLinkProposal` and `IdentityAuditEvent`).
   - Do **not** bulk-enable RLS on existing un-RLS'd tables (`User`, `Customer`, `RenterIdentity`, `ConsentGrant`, `RenterDocument`) inside a feature migration; coordinate their RLS policies under `P1-05` (`B-010`) so Prisma service-role queries and PostgREST exposure are verified together.
3. **Staging & migration rehearsal gate:**
   - Any migration touching `User` / `RenterIdentity` / `Customer` must first pass `prisma migrate deploy` + rollback/forward-repair rehearsal on the isolated `P1-02`/`P1-03` PostgreSQL 17 staging database before founder release approval (`B-009`).

---

## 11. Test Plan Mapping to Board `P1-05` and `P3-02`

### 11.1 Mapping to `P1-05` (Controller / Tenant / Capability / Consent Security Audit)

| Test ID | Target Suite / Layer | Verification Scope | Expected Outcome |
|---|---|---|---|
| `AM-SEC-01` | Nest controller/service spec + HTTP test | Anti-enumeration on `POST /portal/identity/verify-claim` for unknown CIN, existing unlinked `RenterIdentity`, existing claimed `RenterIdentity`, and blacklisted `RenterIdentity`. | Uniform `202` response body/timing shape; zero leak of `riskLevel`, `reviewCount`, or prior claim ownership. |
| `AM-SEC-02` | `PortalController` + `AuthGuard` + `RenterGuard` spec | Unverified email (`isVerified: false`), `AGENT`/`OWNER` role, and `ROOT_ADMIN` with `isImpersonated: true` calling `/portal/identity/*` and `/portal/claim-invite`. | `403` (`EMAIL_VERIFICATION_REQUIRED` or `IMPERSONATION_NOT_ALLOWED_FOR_IDENTITY_ACTION` / `RenterGuard` denial); zero DB mutations. |
| `AM-SEC-03` | `CustomersController` + `CapabilitiesGuard` spec | Cross-tenant `POST /customers/:id/confirm-identity-link` (Agency A targeting Agency B's `customerId`) and caller lacking `customer.manage`. | `404` cross-tenant; `403` missing capability. |
| `AM-SEC-04` | `ConsentService` + `PortalService` integration spec | Auto-match creates `CustomerLinkProposal` and confirms `Customer.userId`, then agency immediately calls `GET /agency/consent/documents/:renterUserId`. | Still `403 No active consent grant` until renter explicitly approves a `ConsentGrant` for that agency and within `scope`. |
| `AM-SEC-05` | `PortalService` + `TrustService` concurrency test (real Postgres) | Two users concurrently submit claims for the same `identityHash`; two concurrent `resolveIdentityForCustomer` calls for a new CIN; concurrent `confirm` + `deleteAccount`. | At most one `User.renterIdentityId` bound (unique index enforced, second moves to `DISPUTED`); no unhandled `P2002` 500s. |
| `AM-SEC-06` | `Redaction` + `AuditLog` / `IdentityAuditEvent` spec | Submit `verify-claim` and `decide` with synthetic CIN/passport/tokens; inspect persisted audit payloads and logger output. | Zero occurrences of raw `identityNumber`, `identityHash`, or tokens in logs or `AuditLog`/`IdentityAuditEvent`. |
| `AM-SEC-07` | PostgreSQL SQL / RLS check (`P1-01`/`P1-05` suite) | Verify `pg_class.relrowsecurity = true` and zero `PUBLIC`/`anon`/`authenticated` grants on `IdentityVerificationClaim`, `CustomerLinkProposal`, `IdentityAuditEvent`. | All three new tables have RLS enabled and zero client-role privileges. |

### 11.2 Mapping to `P3-02` (Close Core Gaps & Prove Booking / Payment / Deposit / Reconciliation Cycles)

Master plan `PLATFORM_READINESS_MASTER_PLAN_20261117.md:290` explicitly requires: *"Verify customer-to-renter linking and consent boundaries under duplicate/changed email/phone cases."*

| Test ID | Target Suite / Layer | Journey / Edge Case Covered | Expected Outcome |
|---|---|---|---|
| `AM-E2E-01` | Live-DB E2E + Playwright (FR/AR/EN) | Renter signs up with **changed email and changed phone** vs Agency A's existing `Customer` row (same CIN), completes `IAL2` proofing (Option B or Agency C confirmation), confirms `CustomerLinkProposal`. | `Customer.userId` links cleanly; `/portal/bookings` displays Agency A's booking; consent request + approval reveals only scoped `RenterDocument`s. |
| `AM-E2E-02` | Live-DB E2E | Duplicate agency records: Agency A and Agency B both hold `Customer` rows for same CIN. Renter links Agency A only. | Agency A sees `linkedRenterUserId` and can request consent; Agency B does **not** see `Customer.userId` or learn of Agency A's link until renter confirms Agency B's proposal or claims Agency B's invite. |
| `AM-E2E-03` | Live-DB E2E | Blacklisted `RenterIdentity` deletes portal account (`deleteAccount`), creates a new account with reformatted CIN (`ab-123 456`), and attempts booking at Agency B. | `User.renterIdentityId` unlinked cleanly on deletion; `RenterIdentity` + `BlacklistEntry` survive; `BookingsService.create` at Agency B still hard-locks unless manager overrides (`TRUST_OVERRIDE` audited). |
| `AM-E2E-04` | Live-DB E2E | `CustomerInvite` interaction: Agency A issues invite for Customer 1; verified Renter 2 (different `renterIdentityId`) attempts `POST /portal/claim-invite`. | Rejected with `409`; `Customer.userId` unchanged; invite not silently transferred to mismatched identity. |
| `AM-E2E-05` | Backend integration | Staff updates `Customer.identityNumber` via `PATCH /customers/:id` to fix a typo on an unlinked vs already-linked customer. | Unlinked customer re-resolves `renterIdentityId`; linked customer rejects conflicting CIN edit until unlinked/re-confirmed. |
| `AM-E2E-06` | Staging acceptance | Flag-off behavior (`IDENTITY_AUTOMATCH_MODE=disabled`). | `POST /portal/identity/verify-claim` fails closed (`503 ServiceUnavailableException` or hidden UI entry point), never returns fake verification success (`P3-02` no fabricated success rule). |

---

## 12. Phased Rollout

Aligned strictly with `docs/progress/EXECUTION_BOARD.md`:

- **Phase 0 / Current `main` (Already Landed):**
  - `CustomerInvite` (PRs #52 / #58) handles counter/WhatsApp linking without auto-match. Auto-match remains unimplemented.
- **Phase 1 (`P1-05`, `P1-02`, `P1-03`, `P1-04`, `P1-07`):**
  - Complete `P1-05` negative authz/consent/RLS audit (including checking `User.renterIdentityId` duplicates in `P1-01` remainder).
  - Provision isolated staging (`P1-02`) and shared throttling backend (`P1-07`) required to enforce online CIN brute-force limits across replicas.
- **Phase 2 (`P2-03` — Selective PR #7 Remainder):**
  - Implement `IdentityVerificationClaim`, `CustomerLinkProposal`, `IdentityAuditEvent`, and `/portal/identity/*` + `/customers/:id/confirm-identity-link` behind **`IDENTITY_AUTOMATCH_MODE=disabled`** (fail-closed default, matching `AI_VISION_MODE` and `PAYMENT_PROVIDER` in `ENVIRONMENT_PROVIDER_DATA_MATRIX.md`).
  - Rehearse migration on `P1-02` staging PostgreSQL 17 and close legacy PR #7 with pointer to this design + replacement PR.
- **Phase 3 (`P3-01`, `P3-02`, `P3-05` — Controlled Web Pilot):**
  - Enable `IDENTITY_AUTOMATCH_MODE=agency_confirmed` (Option C) or `document_manual_review` (Option B with `ROOT_ADMIN` ops review) in staging first; pass `AM-SEC-01..07` and `AM-E2E-01..06` in FR/AR/EN.
  - Pilot with 1 → 3–5 agencies only after `B-004` legal/retention approval covers `RenterDocument` ID-scan retention.
- **Phase 4+ (Post-Pilot Governed AI / KYC):**
  - Optionally introduce OCR pre-fill or third-party KYC vendor (`B-005`) as an advisory signal to pre-populate `verifiedIdentityNumber` for human/policy confirmation—never bypassing `ConsentGrant` or automated identity ownership transfer.

---

## 13. Open Founder Decisions

Before starting `P2-03` implementation of the auto-match slice, the founder (`@MOUBI9A`) must resolve the following decisions (linking existing blockers where applicable):

| # | Decision | Options | Default Recommendation | Related Blocker / Gate |
|---|---|---|---|---|
| **FD-1** | **Pilot proofing strength** | (a) Option C (`AGENCY_CONFIRMED` + `CustomerInvite` only for pilot) vs (b) Option B (`DOCUMENT_UPLOAD` + `ROOT_ADMIN` manual review queue) vs (c) defer to paid KYC vendor. | Start pilot with **Option C** + optional **Option B manual review** for self-registered renters; defer paid KYC/OCR to Phase 4+. | `B-005`, `B-006` |
| **FD-2** | **Agency auto-link consent policy** | When a renter achieves `IAL2`, should matching `Customer` rows in agencies the renter hasn't interacted with in-portal become `CustomerLinkProposal` (renter confirms per agency) or auto-link `Customer.userId`? | **`CustomerLinkProposal` (explicit renter confirmation per agency)** to prevent unsolicited agency visibility & notification spam. | `B-004`, `P1-05` |
| **FD-3** | **Unique verified account per `RenterIdentity` & account-deletion recovery** | Enforce 1 active verified `User` per `RenterIdentity` (`@unique` + clear `User.renterIdentityId` on `deleteAccount`) vs allow multiple portal accounts per CIN. | **1 active verified `User` per `RenterIdentity`** (`@unique`), clearing `User.renterIdentityId` and `Customer.userId` on `deleteAccount` while retaining anonymized `RenterIdentity` / `BlacklistEntry`. | `P1-05`, `P3-02` |
| **FD-4** | **Moroccan Law 09-08 (CNDP) retention & legal text** | Define retention window for `RenterDocument` ID images, rejected `IdentityVerificationClaim`s, and `IdentityAuditEvent`s, plus subprocessor list (`Supabase` storage). | Counsel-approved policy required before enabling Option B / real-user ID uploads in pilot (`P3-05`). | `B-004`, `P2-01` (PR #22) |
| **FD-5** | **OTP channel for Option C2 remote challenges** | Verified email OTP (via `EmailService` / Resend) vs SMS/WhatsApp OTP (`TwilioService`). | Email OTP only until approved WhatsApp sender (`EXT-02` / `BE-15`) and `B-012` mock suppression are resolved. | `B-005`, `B-012`, `PENDING_FOUNDER_INPUTS.md` |
| **FD-6** | **Staff CIN typo / dispute handling** | Reject `PATCH /customers/:id` `identityNumber` changes once `Customer.userId` is verified (require explicit unlink + audit) vs allow silent overwrite. | **Block silent overwrite** once `Customer.userId` is set; require explicit unlink + `AuditLog` entry. | `P3-02` |
| **FD-7** | **Renter-side global audit storage** | Add dedicated `IdentityAuditEvent` table vs make `AuditLog.agencyId` nullable. | **Dedicated `IdentityAuditEvent` table** so existing tenant `AuditLog` invariants (`agencyId` non-null FK) remain untouched. | `P1-02`, `P1-03`, `P1-06` |
