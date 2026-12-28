# P1-05 — Controller Negative-Test Coverage Map (2026-12-09)

Purpose: evidence for the P1-05 acceptance line *"Negative IDOR/authz/consent
suite and review cover every sensitive controller."* This maps each backend
controller to its negative (authz / tenant-isolation / consent) coverage and
records what was added 2026-12-09.

## Baseline (already on `origin/main` before this pass)

- `backend/src/common/multi-tenant-boundary.spec.ts` — 16 tests in one suite:
  "agency A can never reach agency B resources" (the cross-cutting tenant
  boundary).
- Per-domain negative/authz specs across bookings, cars, payments, documents,
  inspections, entitlements, trust, saas-admin, work-orders, diagnostics,
  hub, notifications, onboarding, parts, public, refusal-logs, tasks, webhooks,
  expenses, contracts, agency-staff, accidents, consent, analytics,
  guardian-pdf, guardian-notifications, audit-logs, auth, portal, customers.
- `backend/test/tenant-isolation.e2e-spec.ts` — 8 live-DB e2e tenant-isolation
  tests (separate jest-e2e config; needs a database).

## Gaps found and closed in this pass (2026-12-09)

Three tenant-scoped controllers had no explicit cross-tenant negative test:

| Controller | Endpoint(s) | Scoping in code | Before | After |
|---|---|---|---|---|
| `AiVisionController` | `POST /ai-vision/analyze`, `GET /ai-vision/recent` | `analyzeVehicle(agencyId, carId, …)` → `car.findFirst({ id: carId, agencyId })` → 404 | no cross-tenant test | `ai-vision.service.spec.ts`: car id from another agency 404s, lookup bounded to caller's agency |
| `CheckoutController` (`payments`) | `POST /payments/checkout/:invoiceId` | `createCheckout(agencyId, invoiceId, …)` → `invoice.findFirst({ id, agencyId })` → 404 | no `createCheckout` describe at all | `checkout.service.spec.ts`: cross-tenant invoiceId 404s with zero gateway/session side effects; own-agency invoice proceeds and scopes the session |
| `ReportsController` (`saas-admin`) | `GET /reports/contract/:bookingId` | `booking.findFirst({ id: bookingId, agencyId: user.agencyId })` → 404 | no authz/tenant test (found by PR #82 review) | `reports.controller.spec.ts`: cross-tenant bookingId 404s with no PDF generated; own-agency booking generates and downloads the PDF scoped to the caller |

`ReportsController.downloadFleetAudit` is an unimplemented stub
(NotImplementedException) — covered by the stub, not by this gap.

## Coverage summary after this pass

The map now covers every controller that has a tenant/agency-scoped data path:
the three above were the last explicit gaps. **Caveat (do not over-read):** this
is negative-test coverage, not a sign-off. Each controller is covered by at least
one assertion, but P1-05 acceptance also requires a human review sign-off of this
map plus the live-DB e2e, and the Supabase grants/RLS posture review sign-off —
all still outstanding (see below).

## Not proved by this map (still required for P1-05 acceptance)

- An explicit **review sign-off** covering every sensitive controller (human
  review of the map + the live e2e against real Postgres).
- Supabase exposed-schema grants + RLS policy posture review sign-off (P1-01
  provenance confirmed RLS 8/33 + zero anon/authenticated grants; the policy
  posture sign-off remains).

These are recorded on the P1-05 board row as the remaining acceptance.