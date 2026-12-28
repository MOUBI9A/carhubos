# P1-06 Observability Design: Logging, Redaction, Dashboards, Alerts and Runbooks

**Board task:** `P1-06` — Observability, redaction, alerts, on-call and incident runbooks (`docs/progress/EXECUTION_BOARD.md:68`)

**Board acceptance:** Error/request/provider/DB dashboards; alert reaches owner; tenant/payment/breach/provider/restore runbooks exercised.

**Status of this document:** Design only. It does not claim `P1-06` acceptance. No code, dependency, board, state file or provider setting is changed by this document. Every implementation slice in §6 is a future runtime pull request.

**Base audited:** `origin/main` at `a854a21d6970a0dd2c6c3abb3c21d945d8ed2b83` (documents in `docs/operations/` were checked first: `AI_CONTINUITY_PROTOCOL.md`, `AUTHORITY_MATRIX.md`, `BRANCH_PROTECTION.md`, `CI_GOVERNANCE.md`, `PLATFORM_READINESS_MASTER_PLAN_20261117.md`, `PRODUCTION_TOPOLOGY.md` — none is an observability design. `docs/TELEMETRY_ARCHITECTURE.md` specifies vehicle/OBD telemetry, not application logging; the subset of that system implemented in the backend is inventoried in §1.5.)

**Hard budget:** $0/month incremental spend (founder constraint recorded in issue `#40`). Any option that needs a paid tier, a quota increase or a new always-on host is a founder decision, not an implementation assumption.

**Related canonical documents:**

- Board and phase gate: [EXECUTION_BOARD.md](../progress/EXECUTION_BOARD.md)
- Owners and merge/deploy authority: [AUTHORITY_MATRIX.md](AUTHORITY_MATRIX.md)
- Verified production topology (Vercel + Supabase, `main` auto-deploys): [PRODUCTION_TOPOLOGY.md](PRODUCTION_TOPOLOGY.md)
- Backup/restore baseline: [BACKUP_RESTORE.md](../devops/BACKUP_RESTORE.md)
- Platform readiness plan, observability exit gate: [PLATFORM_READINESS_MASTER_PLAN_20261117.md](PLATFORM_READINESS_MASTER_PLAN_20261117.md)
- Historical observability status: [PILOT_READINESS_FINAL.md](../audit/PILOT_READINESS_FINAL.md)

**Known blockers affecting this design (not solved here):**

- Issue `#17` (open): recurring Vercel container `Application exited with code 1` events; detailed stacks fall outside Hobby-plan log retention.
- Issue `#40` (open): post-merge CI jobs failing before execution at the `a854a21` merge; post-merge verification is blocked until it is explained. Any PR for this document shows the same CI condition; that is not evidence about the document.
- Blocker `B-009` (`.agents/state/BLOCKERS.md`): merging to `main` auto-deploys to production, so every slice in §6 keeps the founder merge gate for runtime/dependency changes.
- Blockers `B-003`/`P1-02`/`P1-03`: production-shaped staging and managed PITR are not yet accepted, which limits how the restore runbook (§5.3) and staging acceptance tests (§6) can be exercised.

---

## 1. Current state inventory (from code at `a854a21`)

### 1.1 Logging: Nest `Logger` only, no structured-logging library

| Fact | Evidence |
|---|---|
| No `pino`, `winston`, `nestjs-pino` or Sentry/OTel dependency in `backend/package.json` (dependencies at `backend/package.json:24-48`; `@opentelemetry/api` appears only as a transitive entry in `frontend/package-lock.json`, never imported by application code) | `backend/package.json:24-48` |
| 25 `new Logger(...)` constructions: 24 field loggers (`private readonly logger = new Logger(X.name)`) in services/filters/interceptor, plus the `HTTP` request logger in bootstrap | e.g. `backend/src/portal/portal.service.ts:30`, `backend/src/vault/vault.service.ts:68`, `backend/src/main.ts:21` |
| 54 backend logger call sites: 52 `this.logger.*` in 22 files (levels: `log` 23, `error` 17, `warn` 11, `debug` 1), 1 dynamic `this.logger[level]` call, 1 `requestLogger.log` call | `backend/src/common/telemetry/automotive-telemetry.service.ts:161`, `backend/src/main.ts:30-42` |
| Only 1 `console.*` in backend production code (fatal bootstrap path) | `backend/src/main.ts:78-80` |
| No log levels configuration, sampling, rotation or transport: output goes to stdout/stderr via Nest's default logger and is captured by the host | `backend/src/main.ts:20` (no custom logger is passed to `NestFactory.create`) |
| Prisma query logging is not enabled (no `log:` option, no `$on` query events), so SQL text/parameters are not emitted by the client | `backend/src/prisma/prisma.service.ts:12-16` |

Consequences: log lines are free-text strings except where a call site manually `JSON.stringify`s an object (§1.2). There is no uniform schema, no per-request context propagation (a service log cannot be joined to its request), and no redaction layer — whatever a template string interpolates is emitted verbatim (§2).

Frontend: 16 `console.*` call sites and no reporting sink — the two error boundaries (`frontend/src/app/error.tsx:19`, `frontend/src/app/global-error.tsx:17`) plus 14 data-fetching hooks/components that `console.error(...)` the caught error object (for example `frontend/src/app/(owner)/dashboard/customers/useCustomers.ts:22`, `frontend/src/app/(owner)/dashboard/bookings/useBookings.ts:72`). Browser-console errors currently reach nobody.

### 1.2 What is already structured (keep and build on)

| Capability | Evidence | Limitation |
|---|---|---|
| Request ID middleware: preserves a bounded (≤128 chars) inbound `x-request-id` or generates a UUID, sets it on the request and the `x-request-id` response header | `backend/src/common/middleware/request-id.middleware.ts:16-22`, wired at `backend/src/main.ts:26` | ID is not propagated into service logs outside the HTTP layer (no async-local context) |
| Structured HTTP request log on response finish: `event=http_request`, `requestId`, `method`, `path`, `statusCode`, `durationMs` | `backend/src/main.ts:27-45` | Plain `Logger.log(JSON.stringify(...))` — no level/schema consistency with other loggers |
| Query string deliberately excluded from `path` (comment cites the Vercel `_vercel_share` bypass token) | `backend/src/main.ts:35-38` | Good pattern; must be preserved verbatim in the target design (§4.1) |
| Global exception filter with structured `http_exception` JSON: `requestId`, `method`, `path`, `statusCode`, error *name* only, plus stack as the logger's second argument | `backend/src/common/filters/http-exception.filter.ts:36-49`, registered at `backend/src/main.ts:46` | Stack is raw (see R-08); no error fingerprint/grouping anywhere |
| Graceful shutdown hooks for `SIGTERM`/`SIGINT` (comment: Vercel Containers scale-down must not look like a crash) | `backend/src/main.ts:72-74` | Relevant to issue `#17` triage (§5.4) |
| Automotive telemetry interceptor: parses/propagates W3C `traceparent`/`x-trace-id`, sets `X-Trace-Id` + `traceparent` response headers, emits structured span JSON **only** for `/api/diagnostics`, `/api/work-orders`, `/api/parts` | `backend/src/common/telemetry/automotive-telemetry.interceptor.ts:23-47` (headers, all routes) and `:49-85` (span logs, automotive routes only) | `traceId` is a second, un-unified correlation system next to `requestId`; span logs carry actor/agency IDs (see R-07) |
| VIN masking before emission (`VF1***5678`) in every telemetry event that includes a VIN | `backend/src/common/telemetry/automotive-telemetry.service.ts:66-71`, used at `:108`, `:122` | Only VINs are masked; no equivalent helper exists for names, phones, plates or paths |

### 1.3 Error handling

- `AllExceptionsFilter` (`@Catch()`, `backend/src/common/filters/http-exception.filter.ts:12-14`) is the single global filter. Unknown errors become a generic 500 body (`{ message: 'Internal server error', statusCode: 500 }`, `:26-29`); the response always carries `timestamp`, query-free `path` and `requestId` (`:51-56`). Internal error *messages* are not leaked to clients for non-`HttpException` failures — good.
- There is no error-tracking integration (no Sentry DSN, no capture call, no fingerprinting, no alert on error-rate) in backend or frontend (`backend/package.json:24-48`; frontend search in §1.1). Errors are visible only as log lines in the host's runtime log and, today, as Vercel's own runtime-error grouping (the `/container` exit-code-1 events in issue `#17` came from that external grouping, not from application code).
- Bootstrap failure is the one unstructured path: `console.error('Fatal error during bootstrap:', err)` then `process.exit(1)` (`backend/src/main.ts:78-81`). This is the exact code path consistent with issue `#17`'s exit events, and its output is raw (§5.4).

### 1.4 Audit trail (`AuditLogsService`) — DB trail, not log trail

- Storage: `AuditLog` model with `agencyId`, `actorId`, `action`, `entityType`, `entityId`, nullable JSON-string `beforeState`/`afterState`, nullable `ipAddress`, `createdAt` (`backend/prisma/schema.prisma:288-303`). **No call site ever sets `ipAddress`** (the only references in `backend/src` are the schema field), and no audit row carries a `requestId`.
- Writer: `AuditLogsService.log(...)` stringifies whatever `beforeState`/`afterState` it is given, with no field allowlist or redaction (`backend/src/audit-logs/audit-logs.service.ts:8-28`, stringify at `:24-25`). The module is `@Global()` and exported (`backend/src/audit-logs/audit-logs.module.ts`).
- Coverage: **28 `auditLogs.log(...)` call sites in 12 files** — bookings (8), cars (3), work-orders (3), customers (2), trust controller (2), payments (1), auth (1), inspections (1), public (1), onboarding (1), `saas-admin` service (4), `saas-admin/forensic` (1). Actions cover booking/deposit lifecycle, car create/update-price/delete, work-order transitions, blacklist, tenant provision, subscription/invoice changes, impersonation start (`backend/src/saas-admin/forensic.service.ts:75`).
- Gaps by inspection: most service modules (52 `*.service.ts` files in `backend/src`) emit no audit rows — including users/agency-staff administration, documents/vault uploads and downloads, contracts, checkout, entitlements, notifications, consent changes, and login/session events (the sole auth audit row is account deletion, `backend/src/auth/auth.service.ts:577`). A tenant-isolation or credential incident therefore cannot be reconstructed from the audit trail alone today (§5.1).
- Read side: agency trail is `OWNER`/`MANAGER`/`ROOT_ADMIN`-only (`backend/src/audit-logs/audit-logs.controller.ts`), `take: 100`, newest first (`backend/src/audit-logs/audit-logs.service.ts:30-36`); platform view for `ROOT_ADMIN` is paginated with a hard cap of 100 and actor enrichment (`backend/src/audit-logs/audit-logs.service.ts:46-90`, `findAllPlatform`). Adequate for pilot volume; not a log-analytics store.

### 1.5 Health endpoints and throttling (signals already exported)

| Signal | Evidence |
|---|---|
| `GET /api/health` (global prefix `backend/src/main.ts:70`): liveness only, returns `{status:'ok', service:'fider-api', timestamp}`, never touches the DB | `backend/src/app.controller.ts:17-25`; proven by `backend/src/app.controller.spec.ts` ("reports process liveness without touching the database") |
| `GET /api/ready`: readiness, runs `SELECT 1` via Prisma, returns 503 `ServiceUnavailableException` when the DB is unreachable | `backend/src/app.controller.ts:31-48`, covered in `backend/src/app.controller.spec.ts` |
| Local Compose gates the frontend on backend `/api/ready` health (`docker-compose.yml:56-67`) and the backend image `HEALTHCHECK` probes `/api/health` (`backend/Dockerfile:39-40`) | `docker-compose.yml:14-18,56-67`; `backend/Dockerfile:39-40` |
| The **production** Vercel container image has no `HEALTHCHECK` and starts `node dist/main` directly as PID 1 with `STOPSIGNAL SIGTERM` | `backend/Dockerfile.vercel` (final `CMD ["node","dist/main"]`, no `HEALTHCHECK`) |
| Global throttling: `ThrottlerGuard` as `APP_GUARD`, 60 s TTL, limit from `THROTTLE_LIMIT` env (default 100) | `backend/src/app.module.ts:59-64,113-116` | In-memory store by default — shared-store/multi-replica behavior is `P1-07`, not this design; observability only needs the resulting 429s to stay visible in request logs |

### 1.6 External dashboards already available (verified topology, plan-dependent detail)

From [PRODUCTION_TOPOLOGY.md](PRODUCTION_TOPOLOGY.md): production is one Vercel project (`carhubos`, Hobby plan, team `hel-moues-projects`) serving a Next.js frontend service and the NestJS container service, with Supabase project `carhubos` (`eu-west-1`, PostgreSQL 17) as database and private `vault-files` bucket.

| Dashboard | What it already shows today | Known limit |
|---|---|---|
| Vercel project → Logs / Runtime (container service) | Application stdout/stderr, build logs, deployment status, runtime-error grouping (source of the `#17` exit events) | On Hobby, detailed-log retention is short — issue `#17` and `docs/audit/PILOT_READINESS_FINAL.md` both record stacks ageing out before triage. Retention/alerting by plan must be re-verified in the dashboard at implementation time; this design does not assume a number. |
| Vercel → Deployments / Domains | Exact deployed SHA per deployment, domain health (production domains verified in topology doc) | Deployment success ≠ application acceptance (`B-009`) |
| Supabase dashboard → Project Health / Database / Logs | DB health status, table/query views and Postgres/API/Auth/Storage logs, subject to the project's current plan; project status was `ACTIVE_HEALTHY` at topology audit | Plan, log retention and PITR availability are `P1-02` decisions; do not promise PITR windows from this document |
| Supabase Storage | Private `vault-files` bucket inventory | Upload/download authorization is application-side; storage errors surface in app logs (§2, R-04) |
| GitHub | PR checks, Actions runs, issues (`#17`, `#40`), deployment status per SHA | Issue `#40`: required CI currently fails before execution — GitHub cannot be the only evidence/alert channel until that is resolved |

Nothing above is wired to alert the owner today: `docs/audit/PILOT_READINESS_FINAL.md` states the remaining condition explicitly — "connect an external centralized error/uptime/alerting system and verify alert delivery with a synthetic failure."

---

## 2. Redaction / PII-in-logs risk list

Method: every backend `this.logger.*` / `requestLogger.*` / `console.*` call site was enumerated (54 sites, §1.1) plus the 16 frontend `console.*` sites, and each interpolated or serialized value was classified. **Result: 12 grouped risk findings (R-01…R-12) covering 33 backend log statements, plus 1 systemic audit-DB finding counted inside R-11, plus 16 frontend console sites (R-10).** Severity is about log-store exposure (host runtime logs, anyone with dashboard/log access, future aggregators/trackers), not about the values' sensitivity in the database.

| ID | Sev | Finding | Statements | Evidence (file:line) |
|---|---|---|---|---|
| R-01 | High | Full phone number in WhatsApp send logs; mock path also logs the entire message body (message templates embed plate/brand/model/dates — see the caller at `automations.service.ts:137-148`) | 2 | `backend/src/integrations/twilio/twilio.service.ts:155-157` (`Sending real WhatsApp message to ${formattedTo}`), `:170-172` (`WhatsApp message to ${formattedTo}: ${message}`) |
| R-02 | High | Email recipient + subject logged by the dev provider; Resend provider logs the provider's error body verbatim (which can echo recipient/payload fragments) | 2 | `backend/src/email/providers/development-email.provider.ts:22-24` (`Mock delivery to "${payload.to}" — Subject: "${payload.subject}"`), `backend/src/email/providers/resend-email.provider.ts:32` (`Resend API failed … ${errorBody}`) |
| R-03 | High | Customer first name and vehicle license plate interpolated into cron logs | 2 | `backend/src/automations/automations.service.ts:173-175` (`Customer: ${booking.customer.firstName}`), `:99-101` (`for car ${doc.car.licensePlate}`) |
| R-04 | Med-High | Storage paths logged on every vault failure path. Paths embed agency/user IDs and the sanitized original filename (`${agencyId}/${uuid}-${filename}` / `renter-documents/${userId}/${uuid}-${filename}`), so a filename like a document scan name leaks with the tenant id | 5 | `backend/src/vault/vault-storage.service.ts:59-61`, `:112-114`, `:134-136`; `backend/src/vault/vault.service.ts:115-117` (path built at `:99`); `backend/src/portal/portal.service.ts:151-153` (path built at `:136`) |
| R-05 | Medium | Outbound webhook destination URLs logged on success and failure. A URL can carry query credentials and always reveals the tenant's integration host/path | 2 | `backend/src/webhooks/webhooks.service.ts:62`, `:101` |
| R-06 | Medium | Pseudonymous IDs in otherwise innocuous logs: user id on push-token registration (the token *value* itself is correctly never logged), customer id in the Stripe-mock deposit log, checkout session id + amount in the mock gateway, car id in AI-vision preview | 4 | `backend/src/notifications/notifications.service.ts:37`; `backend/src/integrations/stripe/stripe.service.ts:33-35`; `backend/src/payment-gateway/providers/mock.gateway.ts:34-36`; `backend/src/ai-vision/ai-vision.service.ts:50-52` |
| R-07 | Medium | Telemetry events serialize actor/agency/session/work-order IDs by design (correlation data — acceptable only under log access control + retention, §4.1), plus a free-text parts `query` and supplier names | 8 | `backend/src/common/telemetry/automotive-telemetry.interceptor.ts:53-68`, `:72-87`; `backend/src/common/telemetry/automotive-telemetry.service.ts:99-110`, `:114-124`, `:128-141`, `:145-156`, `:161-172`, `:176-187` (query/suppliers at `:183-185`). VIN is the mitigated exception (`:66-71`) |
| R-08 | Low-Med | Raw error messages/stacks echoed: provider error text, Puppeteer error text, exception stack as second logger argument, and the unstructured bootstrap `console.error(err)` (the `#17` path — needed for diagnosis, but currently unredacted and unstructured) | 5 | `backend/src/integrations/twilio/twilio.service.ts:166`; `backend/src/email/providers/resend-email.provider.ts:39` (+ `err.stack`); `backend/src/pdf-engine/pdf-engine.service.ts:120`; `backend/src/common/filters/http-exception.filter.ts:48`; `backend/src/main.ts:79` |
| R-09 | Low | Environment/config value interpolated into a warning (provider-name typo string; not a secret, but the pattern would be dangerous if copied to a credential var) | 1 | `backend/src/payment-gateway/payment-gateway.service.ts:40-42` |
| R-10 | Medium (today) / High (once shipped to a tracker) | Frontend logs whole caught error objects to the browser console. Harmless-ish today because nothing collects them; becomes a disclosure channel the moment an error tracker forwards raw events | 16 sites | `frontend/src/app/error.tsx:19`, `frontend/src/app/global-error.tsx:17`, `frontend/src/app/onboarding/page.tsx:171`, `frontend/src/components/diagnostics/offlineBuffer.ts:59,93`, and 11 dashboard hooks/pages (e.g. `useCustomers.ts:22`, `useBookings.ts:72`, `useFleet.ts:22`, `work-orders/page.tsx:409,427`) |
| R-11 | High (audit DB, not stdout) | `AuditLogsService.log` persists caller-supplied `beforeState`/`afterState` verbatim as JSON strings — no allowlist, no redaction, no size cap. Concrete cases: account deletion stores the user's **email + name** in `beforeState` even though the user row is then scrubbed (`backend/src/auth/auth.service.ts:583` vs scrub at `:588-600`), defeating the scrub for retention purposes; car update/delete store **entire** old/new car objects | 1 systemic + 2 concrete patterns | `backend/src/audit-logs/audit-logs.service.ts:24-25`; `backend/src/auth/auth.service.ts:577-585`; `backend/src/cars/cars.service.ts:200-207`, `:232-238` |
| R-12 | Low | User-controlled automation rule name (free text, may contain anything an agency typed) interpolated into engine logs | 2 | `backend/src/automations/automation-engine.service.ts:81-83`, `:90` |

**Positive controls already present (preserve in target design):** query strings excluded from both structured loggers (`backend/src/main.ts:35-38`, `backend/src/common/filters/http-exception.filter.ts:31-34`); only the error *name* in structured filter output (`:43-46`); push-token value and API keys are never logged (`backend/src/notifications/notifications.service.ts:37` logs id+platform only; `backend/src/email/providers/resend-email.provider.ts:18` sends the key in a header that is not logged); Twilio missing-credentials warning is value-free (`backend/src/integrations/twilio/twilio.service.ts:29`); VIN masking (`automotive-telemetry.service.ts:66-71`); Prisma query logging off (`backend/src/prisma/prisma.service.ts:12-16`).

**Explicit non-findings (checked, do not re-litigate):** no log statement was found interpolating passwords, JWTs, `Authorization` headers, cookies, webhook *secrets* (the HMAC secret at `backend/src/webhooks/webhooks.service.ts:81-87` is used but not logged), or raw request bodies. The risk is identifier/free-text leakage (R-01…R-09, R-12), raw-error echo (R-08), and audit-trail over-capture (R-11) — not credential logging today. The target design (§4.1) exists to keep it that way when an aggregator/tracker with longer retention is attached.

---

## 3. Design principles for the $0 target

1. **Stdout is the transport.** The production container already runs Node as PID 1 (`backend/Dockerfile.vercel`); Vercel captures container stdout/stderr. No log files, no in-container agents, no paid drain required for the pilot design. (If a future aggregator is adopted, it consumes the same JSON lines.)
2. **One schema, allowlisted fields.** Every line is JSON with `ts`, `level`, `service`, `event`. Context (`requestId`, `traceId`) is injected by the logger, never interpolated by call sites. Anything not on the per-event allowlist does not ship.
3. **Correlation before content.** `requestId` (existing `x-request-id`, `request-id.middleware.ts:16-22`) and `traceId` (existing `traceparent` parsing, `automotive-telemetry.interceptor.ts:23-47`) are unified into one async-local context so HTTP, filter, telemetry and service logs for one request share both IDs. The existing separate systems are merged, not replaced.
4. **Redact at the logger boundary, not at 54 call sites.** Call-site fixes (§6, Slice 0) remove the worst interpolations, but the durable control is a redaction layer in the logger configuration (deny-listed paths + pattern scrubbers) so future `logger.log(\`…${user.email}\`)` cannot silently leak. VIN masking is carried over as the model.
5. **Errors are grouped outside the request path.** A `captureException` port (§4.2) is the only integration point; the default sink is a scrubbed structured log line. No tracker account, DSN or SDK ships until the founder picks the backend (§4.2 decision gate).
6. **Alerts carry no application data.** Monitors check `/api/health` + `/api/ready` and report name/status/timestamp only. Alert payloads never include URLs with query strings, headers, bodies or IDs.
7. **Every slice is reversible by revert.** Runtime slices merge only through the founder gate (`B-009`, `AUTHORITY_MATRIX.md`): `main` auto-deploys, so each slice is independently revertible to the previous Vercel deployment.

## 4. Target design

### 4.1 Structured JSON logging + request IDs

**Library choice: `pino` via `nestjs-pino` (recommended), `pino` core + a thin Nest `LoggerService` adapter (acceptable fallback), built-in Nest `Logger` with manual JSON (zero-dependency fallback).**

| Option | Fit | Cost/risk |
|---|---|---|
| **`pino` + `nestjs-pino`** — recommended | JSON-native, fastest of the candidates, built-in `redact` paths, `pino-http` `genReqId`/auto-logging maps directly onto the existing `requestIdMiddleware` (`request-id.middleware.ts:16-22`), Nest `LoggerService` interface keeps the 24 existing `new Logger(...)` call sites working (`app.useLogger`) while new code logs structured objects. Stdout-only in production; `pino-pretty` as a dev-only transport if wanted | New production dependency → dependency PR rules (pin exact versions, lockfile audit, container-size check with Puppeteer image). Founder merge gate applies |
| `pino` core + hand-written adapter | Same engine, fewer moving parts; team owns the adapter | More code to maintain; request-context plumbing is DIY |
| `winston` / `nestjs-winston` | Familiar, pluggable transports | Heavier/slower, callback-style API fights the existing structured-object call sites in `main.ts`/filter/telemetry; transports invite file/agent sprawl the container doesn't need. Not recommended |
| Keep Nest `Logger`, standardize `JSON.stringify` + add `AsyncLocalStorage` + a redactor helper | Zero new dependencies — the only option shippable without a dependency PR | No built-in redaction/sampling/levels discipline; 54 call sites must each be migrated by hand; schema drift recurs. Acceptable as Slice 0/1 interim, weak as the end state |

Whichever option the founder approves, the configuration contract is identical:

```text
{ ts, level, service:"fider-api", env, event,
  requestId?, traceId?, actorId?, agencyId?,       // injected context, §3.3
  method?, path?, statusCode?, durationMs?,         // HTTP events only; path NEVER with query string
  provider?, outcome?,          // coded enums for provider events (payment/email/whatsapp/webhook)
  error?: { name, message(scrubbed), fingerprint? },
  msg? }
```

Redaction rules (logger-level, defense in depth behind Slice 0 call-site fixes):

- **Never-log fields** (removed or replaced with `[redacted]` regardless of source): `password`, `token*`, `secret*`, `apiKey`, `authorization`, `cookie`, `*.client_secret`, signed URLs, raw `req.body`/`req.headers`/`req.query`.
- **Identifier fields** (allowlisted per event, access-controlled in the log store): `actorId`, `agencyId`, `requestId`, `traceId`, entity IDs. These are correlation data, not secrets — but R-06/R-07 show they must be a deliberate choice per event, with retention (§4.3) decided by the founder.
- **Free-text scrubbing**: email addresses, phone numbers (`+212…` shapes), VINs beyond the existing mask, license plates and bearer-token patterns are scrubbed by pattern even inside `msg`/error text. Webhook URLs reduce to scheme+host. Storage paths reduce to bucket + extension (or a short hash of the path).
- **Stacks**: retained in the error tracker's scrubbed event and in `error`-level log lines for server-side diagnosis (R-08), but only after the same scrubbing; never in alert payloads, never in API responses (already true for non-`HttpException`, `http-exception.filter.ts:26-29`).

Implementation shape (for Slice 1, §6): a `common/logging` module exporting (a) the configured logger/`LoggerService`, (b) an `AsyncLocalStorage` request-context (`requestId` from existing middleware semantics, `traceId` from existing interceptor parsing, `actorId`/`agencyId` set post-auth), (c) the redaction config, (d) typed helpers (`logHttp`, `logProviderOutcome`) so new call sites cannot interpolate raw values. Existing `Logger` instances keep working through Nest's logger override while high-risk call sites migrate first.

### 4.2 Error tracking — founder decision required

All options are $0-achievable; they differ in data-residency, operations burden and lock-in. **No DSN, SDK or account is created by this design document.**

| Option | What it gives | Burden / risk at pilot scale |
|---|---|---|
| **A. Sentry free tier** (backend + frontend projects) | Grouping/fingerprinting, release tracking, alert rules to email, source-map/symbolication for the Next.js frontend, mature scrubbing (`beforeSend`: drop emails/phones/headers/query) | Fastest time-to-value. Requires a Sentry account + founder approval as a named subprocessor (region/retention checked at signup time — verify current free-tier limits, event quotas and sampling before enabling; disable Replay/Profiling/Performance sampling by default to stay at $0 and out of PII). Hard cap: sample + scrub so quota exhaustion degrades to log-only, never to silent data spilling |
| **B. Self-hosted GlitchTip** (Sentry-protocol compatible, OSS) | Same grouping UX, data stays on founder-controlled infra, $0 license | Needs an always-on host with a database and backups — neither Vercel Hobby containers nor the current single Supabase project are a free persistent home for it without a `P1-02`-style decision. Honest cost is founder operations time, not money. Defer unless data-residency ruling excludes A |
| **C. Self-hosted Sentry** | Full feature set | Heavy stack (multiple services, Postgres/Redis/Kafka-class footprint). Rejected at pilot scale |
| **D. Log-only (interim default)** | Structured scrubbed error lines in Vercel runtime logs + GitHub issue created by the alerting slice (§4.3) | No grouping/dedup; `#17`-class triage stays manual. This is the Slice 1/2 default until the founder picks A or B |

Recommendation: adopt **D immediately** (Slice 1), decide **A vs B** at the Slice 2 gate with the subprocessor/retention check recorded in `.agents/state/DECISIONS.md` by the founder. Either way, the integration point is a provider-neutral `captureException(err, {requestId, traceId, scrubbedContext})` port in `common/logging`; the filter (`http-exception.filter.ts`) and bootstrap (`main.ts:78-81`) call it, the frontend error boundaries (`error.tsx:19`, `global-error.tsx:17`) call its browser twin with event data scrubbed client-side first (R-10). Sampling defaults: 100% of unhandled 5xx in pilot, 0% of handled 4xx, kill-switchable by env (`ERROR_TRACKING_ENABLED=false` ⇒ log-only, no network calls).

### 4.3 Dashboards and $0 alerting, mapped to board acceptance

Board acceptance (`EXECUTION_BOARD.md:68`): *"Error/request/provider/DB dashboards; alert reaches owner; tenant/payment/breach/provider/restore runbooks exercised."*

| Board dashboard | Interim ($0, today + Slice 3 queries) | Target once §4.1/§4.2 land |
|---|---|---|
| **Error** | Vercel runtime-error grouping for the container service (the `#17` signal); `http_exception` JSON lines searchable in Vercel runtime logs by `requestId`/`statusCode` | Error tracker issue list grouped by fingerprint (Option A/B), linked from logs by `requestId` |
| **Request** | `http_request` lines (`main.ts:27-45`) in Vercel runtime logs: filter by `statusCode>=500`, `path`, slow `durationMs`. Saved searches recorded in §6 Slice 3 checklist | Same JSON lines in whatever log view the founder keeps; 5xx-rate and p95-by-path computed from `statusCode`/`durationMs` fields (external uptime monitor gives the independent availability number) |
| **Provider** | Coded outcome lines: payment gateway active/unknown provider (`payment-gateway.service.ts:40-56`), webhook success/failure (`webhooks.service.ts:62,101` after R-05 reduction), email provider selection/failure (`email.service.ts:19-27`, `development-email.provider.ts:12-14` fail-closed in prod), Twilio availability (`twilio.service.ts:29`). Note production posture from topology: `PAYMENT_PROVIDER=DISABLED`, `AI_VISION_MODE=disabled` — provider dashboards are for the *disabled/fail-closed* states until a provider is founder-enabled | Same coded outcomes + provider's own dashboard (e.g. Stripe) only after live enablement per `AUTHORITY_MATRIX.md` payments row |
| **DB** | Supabase dashboard health + `/api/ready` probe (§1.5/§1.6); `AuditLogs` UI for the trail (agency view `audit-logs.controller.ts`, platform view `findAllPlatform`) | Add connection/query signals only if the Supabase plan exposes them at $0 (verify at Slice 3); `/ready` failure remains the alertable signal regardless |

**Alerting at $0 (all options founder-verified at adoption; no payload contains application data):**

1. **External uptime monitor → owner email** (primary). A free-tier monitor (candidate services exist in this class; exact plan limits must be verified on the day — this design needs only 2 URLs: `/api/health` and `/api/ready`, alert on `!=200` for 2 consecutive checks). Account creation is a founder action.
2. **GitHub Actions scheduled probe → GitHub Issue** (secondary, already-available infra): a scheduled workflow curls both endpoints and opens/updates an issue on failure, closing it on recovery. Caveat from issue `#40`: Actions quota/runner failure is itself currently broken, and scheduled workflows are best-effort — useful as a second signal, never the only one.
3. **Vercel built-in notifications**: deployment-failure and team notifications to the project owner (verify toggles in project settings at Slice 3). Covers deploy breakage, not runtime health.
4. **Supabase built-in notifications**: project health/status mail (verify toggles at Slice 3). Covers DB/platform incidents, not app-level 5xx.
5. **Self-check**: the `/ready` endpoint failing is also visible to whoever opens the Supabase/Vercel dashboard; the monitor in (1) exists precisely so nobody has to be looking.

**Alert-reaches-owner acceptance test** (Slice 3, §6): point a staging/preview monitor at a deliberately wrong path (or stop a staging backend) and record: alert sent timestamp, received timestamp, recipient = founder (incident commander per `AUTHORITY_MATRIX.md`), payload contains no IDs/PII. Rollback of the test = delete the test monitor. This test is the literal board phrase "alert reaches owner" — until it is run and recorded, `P1-06` is not done.

**Log retention/access (founder decision, Slice 3):** Vercel Hobby retention is the current ceiling and already proved too short for `#17`. The $0-compatible posture for the pilot: keep JSON lines in the host log store, rely on the error tracker (Option A/B) for long-lived *scrubbed* error records, and record a retention/access decision (who can open runtime logs; how long identifier-bearing lines persist) in `DECISIONS.md`. Exporting raw logs to a third party by default is explicitly out of scope.

### 4.4 On-call and severity (pilot scale)

Per [AUTHORITY_MATRIX.md](AUTHORITY_MATRIX.md), the founder (`@MOUBI9A`, admin/founder/security owner) is **incident commander until explicitly delegated**; collaborators and AI tools may diagnose and prepare but may not command incidents, alter production data or notify customers without authority. `@ChaimaAhaik` has no incident-command authority unless the founder records a delegation.

| Severity | Examples | Response posture |
|---|---|---|
| Sev-1 | Tenant data exposed across agencies; suspected breach; payments recording wrong outcomes; DB data loss | Founder paged by monitor/alerts; §5 runbooks; freeze merges to `main` (auto-deploy) until contained |
| Sev-2 | `/api/ready` down (DB unreachable), container exit loop (`#17` recurrence), provider webhook failure spike, 5xx spike | Founder same-day; capture evidence within log retention first (§5.4 lesson) |
| Sev-3 | Slow endpoints, single provider degradations with fail-closed behavior, frontend render errors | Next business day triage from dashboards; no customer comms without founder gate |

There is no rota to buy at $0: on-call *is* the founder until a delegation is recorded in the authority matrix. The runbooks below are written for one commander + evidence preservation, not for a team handoff.

---

## 5. Incident runbook outlines

Each runbook follows the authority matrix: founder commands, others prepare/preserve evidence. "Exercise" means the §6 Slice 4 drill was actually run (tabletop counts for breach/payment-policy decisions; restore and container-exit must be exercised against real disposable/staging systems).

### 5.1 RB-1 — Tenant isolation breach (one agency sees another's data)

- **Signals:** user report of cross-tenant data; audit trail shows cross-agency reads; `P1-05` negative tests failing; anomalous `agencyId` in telemetry/log context.
- **Commander/owner:** Founder (incident commander; also data owner row for customer-data access). Legal input when required before any external statement (`AUTHORITY_MATRIX.md`).
- **First actions:** (1) preserve evidence — export the relevant audit rows and log lines by `requestId` *before* rotation/retention expires, note exact timestamps/agencies; (2) freeze merges/deployments; (3) identify the boundary crossed (controller missing `agencyId` scope, capability gap, storage path, RLS/grant exposure per `B-010`); (4) contain by the smallest reversible switch (disable the affected route/feature by env/flag if one exists, else founder-approved rollback to previous deployment); (5) do **not** bulk-query production customer data to "check scope" without a founder-scoped, bounded read (`AUTHORITY_MATRIX.md` data row).
- **Evidence gaps to close during the incident:** audit coverage gaps (§1.4) mean some paths leave no trail — record which, as follow-up audit instrumentation work.
- **Recovery/close:** fix + negative IDOR test (tenant A token cannot read tenant B object per route), founder-recorded timeline, decision log entry. Customer/agency notification only on founder (+ counsel) gate.
- **Exercise:** tabletop with a synthetic two-agency fixture in staging + one injected IDOR attempt per sensitive controller family; pass = detected in logs/audit, contained, timeline written.

### 5.2 RB-2 — Payment provider failure (checkout/webhook/reconciliation)

- **Signals:** `PAYMENT_PROVIDER` unknown-value warning (`payment-gateway.service.ts:40-42`), mock-in-production refusal (`:48-55`), webhook parse/signature failures, subscription updates arriving as `webhook:<provider>` audit rows (`backend/src/payments/payments.service.ts:371`), provider-outcome log spike.
- **Commander/owner:** Founder/payment owner (`AUTHORITY_MATRIX.md`). Current production posture is `PAYMENT_PROVIDER=DISABLED` (topology doc) — the expected pilot failure mode is "payments unavailable by design", which must fail closed (503 `Online payments are not enabled`, `payment-gateway.service.ts:63-68`), never fall back to mock.
- **First actions:** (1) confirm active provider from the startup log line (`:56`); (2) if misconfigured, set `DISABLED` (founder action on Vercel env) rather than experimenting with live credentials; (3) preserve raw webhook evidence needed for reconciliation (provider ref, session id) — scrubbed of PII per §4.1; (4) reconcile affected sessions against provider records only under founder scope; (5) never fabricate provider success or hand-edit payment state without the matrix gate.
- **Recovery/close:** provider restored or payments confirmed intentionally disabled; reconciliation record per affected session; tests for signature/idempotency unchanged and green.
- **Exercise:** sandbox/disabled-mode drill — unknown provider value, mock-in-prod refusal, and a bad-signature webhook against staging; pass = fail-closed behavior + coded logs + no payment recorded.

### 5.3 RB-3 — Database restore / PITR

- **Signals:** `/api/ready` 503s, DB unreachable errors, suspected corruption/bad migration on the auto-deploying `main` path (`B-009`).
- **Commander/owner:** Founder + named migration owner (`AUTHORITY_MATRIX.md` migration row). Execution details live in [BACKUP_RESTORE.md](../devops/BACKUP_RESTORE.md) (`scripts/db-backup.sh`/`db-restore.sh`, isolated target only, `ALLOW_DB_RESTORE=YES` guard).
- **First actions:** (1) stop further deploys/merges; (2) confirm whether the fault is connectivity (`/health` OK, `/ready` 503) vs data; (3) identify the recovery point candidate (managed PITR if `P1-02` has accepted it — not yet — otherwise the latest verified logical backup per `BACKUP_RESTORE.md`; stated targets there, RPO ≤24 h / RTO ≤4 h, are *discussion targets*, not measured guarantees); (4) restore **only** to an isolated database, run `/api/ready` + table-count/workflow smoke (`BACKUP_RESTORE.md` drill checklist), record measured RPO/RTO; (5) founder decision to promote, then re-point env (founder-only secret operation).
- **Recovery/close:** drill timing recorded, gaps fed back to `P1-03`; a backup that has never been restore-tested is not a recovery plan (`BACKUP_RESTORE.md`).
- **Exercise:** the `P1-03` disposable restore rehearsal itself; `P1-06` accepts this runbook only when that rehearsal has produced measured RPO/RTO with named owners.

### 5.4 RB-4 — Container exits (issue `#17` recurrence)

- **Signals:** Vercel runtime grouping `Application exited with code 1` on `/container`; `/api/health` flapping; cold-start latency alone is **not** this defect (issue `#17`).
- **Commander/owner:** Founder (incident commander for Sev-2); diagnosis may be delegated, code fixes follow the runtime-merge gate.
- **First actions (retention is the enemy — Hobby windows expire, `#17`):** (1) **immediately** capture the container/runtime logs and grouping detail for the current window (text/digest recorded with timestamps and deployment SHA — do not guess a root cause from expired aggregates); (2) check liveness/readiness now (`/api/health`, `/api/ready`) and the deployed SHA; (3) separate expected `SIGTERM` scale-down (clean hooks, `backend/src/main.ts:72-74`; `node` as PID 1, `backend/Dockerfile.vercel`) from genuine bootstrap exits (`main.ts:78-81` prints the fatal error then exits 1); (4) classify by evidence: DB/network init, Prisma, Chromium/Puppeteer, env/config, port/listen, OOM/resources, shutdown sequencing; (5) patch only the proven cause, with a regression/startup test where practical.
- **Recovery/close:** repeated `/health`+`/ready` success post-release and no new exit grouping in the observation window (issue `#17` acceptance 5). Once Slice 1/2 land, the bootstrap path emits one scrubbed structured fatal line + tracker event, making step 1 automatic.
- **Exercise:** staging container run with an intentionally broken env on a disposable deployment; pass = fatal line captured verbatim in logs/tracker within minutes, classified, and the drill deployment removed.

---

## 6. Phased implementation slices and acceptance tests

Every slice = one scoped PR. Runtime/dependency slices keep the founder merge gate (`B-009` — merge auto-deploys). Slices are ordered so each is independently shippable and revertible; Slice 0 needs no new dependency and can precede any library decision.

### Slice 0 — Redaction fixes at existing call sites (no new dependency)

- Replace the 33 risky interpolations (§2): phone/email/name/plate values → coded outcomes or hashed/truncated identifiers; storage paths → bucket+extension; webhook URLs → scheme+host; free-text rule names/query → lengths or hashes; provider error bodies → status + scrubbed short message. Apply the R-11 allowlist: `beforeState`/`afterState` become small field-picked objects (account deletion: `{reason}` + status, **no email/name**; car update/delete: changed fields only).
- Add/extend unit tests for each touched service's log arguments (assert the sensitive value is absent), plus a repo-level grep test in CI that fails on `logger.*${…email/phone/token…}`-shaped interpolations.
- **Acceptance:** the §2 hunt re-run returns 0 high/medium findings; targeted specs green; no behavior change beyond log content (responses unchanged); founder-gated merge as a runtime change.

### Slice 1 — Structured logging foundation (`pino`/`nestjs-pino` per §4.1 decision, or zero-dep fallback)

- Wire the logger in `main.ts` (replace default Nest logger), unify `requestId`+`traceId` into async-local context, migrate `http_request` (`main.ts:27-45`), `http_exception` (`http-exception.filter.ts:36-49`) and telemetry spans onto the §4.1 schema without changing their field semantics (query-free `path` preserved), enable logger-level redaction, give bootstrap failure (`main.ts:78-81`) a structured fatal line.
- **Acceptance:** every emitted line parses as JSON with `ts/level/service/event`; one synthetic request shows the same `requestId`+`traceId` in HTTP log, any exception log and a downstream service log; a request with `?token=…` proves the query string appears nowhere; container still starts via `node dist/main` and `/api/health`+`/api/ready` pass; dependency audit clean (per `CI_GOVERNANCE.md`).

### Slice 2 — Error tracking port + founder-chosen backend (§4.2 gate)

- Add `captureException` port (default = scrubbed log line, env kill-switch), wire global filter + bootstrap + frontend error boundaries with client-side scrubbing (R-10: strip emails/phones/headers/query before send; never log raw error objects from hooks — replace the 14 hook `console.error` sites with the port or delete them where the boundary already reports).
- Founder records A-vs-B decision + subprocessor/retention/sampling in `DECISIONS.md`; enabling any DSN is a founder env action.
- **Acceptance:** a synthetic staging error (forced 500 + one frontend boundary error) appears grouped in the chosen tracker with `requestId` attached and zero PII fields; disabling the env flag returns to log-only with no network calls; no source maps/replay/profiling enabled by default.

### Slice 3 — Dashboards + $0 alerting (§4.3)

- Record the saved searches/views for the four board dashboards (error/request/provider/DB) in this document's companion checklist; verify Vercel/Supabase notification toggles; create the external monitors (`/api/health`, `/api/ready`) and the GitHub scheduled probe; record the retention/access decision.
- **Acceptance:** synthetic-failure alert reaches the founder (timestamps recorded, payload PII-free); recovery closes the alert/issue; dashboard checklist walked once with screenshots/evidence linked from the PR (evidence in PR artifacts, not committed binaries).

### Slice 4 — Runbook exercises (§5)

- RB-1 tabletop + staging IDOR attempt; RB-2 disabled/sandbox provider drill; RB-3 via `P1-03` rehearsal (blocked until `P1-02`/`P1-03` — record as dependency, do not fake it); RB-4 staging broken-env container drill.
- **Acceptance:** one dated exercise record per runbook (owner, scenario, timeline, evidence, gaps → follow-up issues). Only then may `P1-06` move toward `DONE` (board update itself is a separate founder-gated coordination change, out of scope for the slices above).

### Slice order dependency notes

- Slices 0–1 are unblocked by code alone. Slice 2's backend choice and Slice 3's monitor accounts are founder decisions/actions. Slice 4 RB-3 inherits the `P1-02`/`P1-03` dependency; RB-1's depth inherits `P1-05` findings. Issue `#40` (CI) must be resolved before any slice can claim green required checks on its exact head — slices may be *prepared* under it, not *accepted* under it.

---

## 7. What this design deliberately does not do

- Does not enable Sentry/GlitchTip, create accounts, set DSNs, or choose a log aggregator (all founder-gated, §4.2/§4.3).
- Does not change the audit schema or add audit call sites (R-11 fix is Slice 0 log-content only; broader audit coverage is follow-up work surfaced by RB-1).
- Does not fix throttling storage (`P1-07`), staging (`P1-02`), RLS (`P1-01`/`P1-05`) or CI (issue `#40`); it only consumes their signals.
- Does not claim PITR, retention windows, free-tier quotas or dashboard features beyond what the topology audit verified — each must be re-verified in the provider dashboard at adoption time and recorded then.
