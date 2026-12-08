import * as Sentry from '@sentry/node';
import { REDACTED_PLATE, redactStoragePath, redactText } from '../redaction';

/**
 * Sentry error tracking (P1-06 Slice 2, design PR #61 §4.2 Option A).
 *
 * This module is the single integration point for the error tracker:
 * `initErrorTracking()` reads `SENTRY_DSN` and calls `Sentry.init` only
 * when the DSN parses as a valid Sentry DSN. When the DSN is unset or
 * invalid (the current production state until the founder creates the
 * Sentry project and sets the env var), every export here is a no-op:
 * no SDK client is created and no network call is possible. The
 * `ERROR_TRACKING_ENABLED=false` env var is an additional kill switch
 * (design §4.2) that forces the log-only state even with a DSN set.
 *
 * Privacy posture (design §4.1/§4.2): `sendDefaultPii=false`, no
 * session-replay/profiling/performance sampling (`tracesSampleRate: 0`
 * and no replay integration — replay is browser-only in any case), and
 * a `beforeSend` scrubber that strips emails, phone numbers, license
 * plates, tokens, authorization/cookie data, request bodies/headers and
 * storage paths using the Slice 0 `common/redaction` helpers. The
 * `captureException` port additionally scrubs the error message/stack
 * and only ever sends allowlisted context (source, statusCode, method,
 * query-free path, requestId) — never request bodies, headers, the
 * authenticated user, or raw query strings.
 */

export type ErrorTrackingSource = 'http_exception' | 'bootstrap' | 'manual';

export interface CaptureExceptionContext {
  source?: ErrorTrackingSource;
  /** Correlation id (§4.1 identifier fields); safe to send. */
  requestId?: string;
  traceparent?: string;
  statusCode?: number;
  method?: string;
  /** Query-free route path only; any query string is stripped here. */
  path?: string;
}

let initialized = false;
let enabled = false;

/** Test-only reset so specs can re-run init against mocked `@sentry/node`. */
export function resetErrorTrackingForTests(): void {
  initialized = false;
  enabled = false;
}

export function isErrorTrackingEnabled(): boolean {
  return enabled;
}

/**
 * A valid DSN looks like `https://<public-key>@<host>/<project-id>`
 * (project id numeric, no query/fragment). Anything else is invalid and
 * leaves error tracking disabled.
 */
export function isValidSentryDsn(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const dsn = value.trim();
  if (!dsn) return false;
  try {
    const url = new URL(dsn);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !!url.username &&
      !!url.hostname &&
      !url.search &&
      !url.hash &&
      /\/\d+\/?$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

// License-plate-shaped free text the shared redaction patterns do not
// cover (e.g. `1234 AB 56`, `AB-1234`). Applied before `redactText` so
// the digits are not first consumed by the phone pattern.
const PLATE_PATTERNS: RegExp[] = [
  /\b\d{1,4}[- ]?[A-Z]{2,3}[- ]?\d{1,4}\b/g,
  /\b[A-Z]{2,3}-\d{3,4}\b/g,
];
const PLATE_TOKEN_RE = /\b[A-Za-z0-9]+(?:-[A-Za-z0-9]+){2}\b/g;

/** Scrub free text for a Sentry event: plates, then the Slice 0 patterns. */
export function scrubTextForSentry(value: string): string {
  if (!value) return value;
  let out = value;
  for (const pattern of PLATE_PATTERNS) {
    out = out.replace(pattern, REDACTED_PLATE);
  }
  // Hyphenated letter+digit tokens (`SECRET-999-MA` shaped plates).
  // ISO dates (`2026-12-08`) and purely numeric/alpha tokens survive.
  out = out.replace(PLATE_TOKEN_RE, (match) =>
    /^\d{4}-\d{2}-\d{2}$/.test(match) ||
    !/[A-Za-z]/.test(match) ||
    !/\d/.test(match)
      ? match
      : REDACTED_PLATE,
  );
  return redactText(out);
}

const EXACT_SENSITIVE_KEYS = new Set([
  'password',
  'passwd',
  'pwd',
  'authorization',
  'cookie',
  'cookies',
  'setcookie',
  'credential',
  'credentials',
  'email',
  'emailaddress',
  'phone',
  'phonenumber',
  'telephone',
  'mobile',
  'mobilenumber',
  'whatsapp',
  'plate',
  'licenseplate',
  'licenceplate',
  'platenumber',
  'storagepath',
  'filepath',
  'body',
  'headers',
  'querystring',
  'ipaddress',
  'ip',
  'username',
  'secret',
  'apikey',
  'privatekey',
]);

function isSensitiveSentryKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (EXACT_SENSITIVE_KEYS.has(normalized)) return true;
  return (
    normalized.includes('password') ||
    normalized.includes('token') ||
    normalized.includes('secret') ||
    normalized.includes('apikey') ||
    normalized.includes('privatekey') ||
    normalized.includes('authorization') ||
    normalized.includes('email') ||
    normalized.includes('phone') ||
    normalized.includes('plate') ||
    normalized.includes('storagepath')
  );
}

/** URL reduced to scheme+host+pathname: no query, fragment or userinfo. */
function scrubUrlForSentry(value: string): string {
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return scrubTextForSentry(url.toString());
  } catch {
    return scrubTextForSentry(value);
  }
}

const MAX_DEPTH = 10;

function scrubValue(value: unknown, seen: Set<object>, depth: number): unknown {
  if (typeof value === 'string') return scrubTextForSentry(value);
  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function' || typeof value === 'symbol') {
    return '[redacted]';
  }
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return '[redacted-binary]';
  if (typeof value !== 'object') return '[redacted]';

  if (seen.has(value)) return '[circular]';
  if (depth >= MAX_DEPTH) return '[truncated]';

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => scrubValue(item, seen, depth + 1));
    }
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>,
    )) {
      if (isSensitiveSentryKey(key)) continue;
      const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (normalized === 'abspath') {
        out[key] =
          typeof entry === 'string'
            ? redactStoragePath(entry)
            : redactStoragePath(undefined);
      } else if (normalized === 'url' && typeof entry === 'string') {
        out[key] = scrubUrlForSentry(entry);
      } else if (normalized === 'filename' && typeof entry === 'string') {
        out[key] = scrubTextForSentry(entry.split(/[\\/]/).pop() ?? entry);
      } else {
        out[key] = scrubValue(entry, seen, depth + 1);
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

/**
 * `beforeSend` scrubber (design §4.2): deep-clones the event dropping
 * denylisted keys at any depth (authorization/cookie/token/secret/email/
 * phone/plate/storage-path/body/headers/ip/username) and pattern-scrubs
 * remaining strings via the Slice 0 redaction helpers. The request
 * object loses headers/cookies/body/env/query-string and its URL loses
 * query/fragment/userinfo; the user object and server name are removed
 * (we never set a user, and hostnames are PII-adjacent).
 */
export function scrubSentryEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  const scrubbed = scrubValue(event, new Set(), 0) as Record<string, unknown>;

  const request = scrubbed.request as Record<string, unknown> | undefined;
  if (request && typeof request === 'object') {
    delete request.headers;
    delete request.cookies;
    delete request.data;
    delete request.env;
    delete request.query_string;
  }
  delete scrubbed.user;
  delete scrubbed.server_name;

  return scrubbed as unknown as Sentry.ErrorEvent;
}

/**
 * Scrubbed copy of an error for reporting: name preserved (grouping),
 * message/stack pattern-scrubbed, cause chain dropped. Non-Error
 * throwables become a generic Error carrying the scrubbed text.
 */
export function scrubErrorForReport(error: unknown): Error {
  if (error instanceof Error) {
    const scrubbed = new Error(
      scrubTextForSentry(error.message || error.name || 'Error'),
    );
    scrubbed.name = error.name || 'Error';
    if (error.stack) scrubbed.stack = scrubTextForSentry(error.stack);
    return scrubbed;
  }
  const text =
    typeof error === 'string'
      ? error
      : typeof error === 'number' ||
          typeof error === 'boolean' ||
          typeof error === 'bigint'
        ? String(error)
        : error == null
          ? 'Unknown error'
          : '[non-error throwable]';
  return new Error(scrubTextForSentry(text));
}

/**
 * Initialise Sentry iff `SENTRY_DSN` is present and valid (and the
 * `ERROR_TRACKING_ENABLED=false` kill switch is not set). Returns
 * whether error tracking is enabled. Idempotent: a second call keeps
 * the first call's state so bootstrap can never double-initialise.
 *
 * Note: `@sentry/node` v11 removed `sendDefaultPii` from its option
 * types (the SDK no longer sends default PII); the explicit `false`
 * below records the requirement in the init options the SDK receives
 * and keeps the intent auditable in specs.
 */
export function initErrorTracking(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (initialized) return enabled;
  initialized = true;

  const killSwitch = env.ERROR_TRACKING_ENABLED?.trim().toLowerCase();
  const dsn = env.SENTRY_DSN?.trim();
  if (killSwitch === 'false' || !dsn || !isValidSentryDsn(dsn)) {
    enabled = false;
    return false;
  }

  try {
    const options = {
      dsn,
      environment:
        env.SENTRY_ENVIRONMENT?.trim() || env.NODE_ENV?.trim() || undefined,
      release: env.SENTRY_RELEASE?.trim() || undefined,
      enabled: true,
      sendDefaultPii: false,
      includeServerName: false,
      tracesSampleRate: 0,
      beforeSend: (event: Sentry.ErrorEvent) => scrubSentryEvent(event),
    };
    Sentry.init(options);
    enabled = true;
  } catch {
    enabled = false;
  }
  return enabled;
}

function stripQuery(value: string): string {
  return scrubTextForSentry(value.split('?')[0].split('#')[0]);
}

/**
 * The `captureException` port (design §4.2). No-op when error tracking
 * is disabled (unset/invalid DSN or kill switch) — the common case
 * until the founder sets `SENTRY_DSN`. Never throws into the caller.
 * Only allowlisted, scrubbed context is attached: no user, no request
 * headers/body/query, no raw error payload.
 */
export function captureException(
  error: unknown,
  context: CaptureExceptionContext = {},
): void {
  if (!enabled) return;
  try {
    const report = scrubErrorForReport(error);
    Sentry.withScope((scope) => {
      scope.setTag('source', context.source ?? 'manual');
      if (context.statusCode !== undefined) {
        scope.setTag('statusCode', String(context.statusCode));
      }
      if (context.method) {
        scope.setTag('method', scrubTextForSentry(context.method));
      }
      if (context.path) {
        scope.setExtra('path', stripQuery(context.path));
      }
      if (context.requestId) {
        scope.setExtra('requestId', context.requestId);
      }
      if (context.traceparent) {
        scope.setExtra('traceparent', context.traceparent);
      }
      Sentry.captureException(report);
    });
  } catch {
    // An error tracker must never break the request/bootstrap path.
  }
}

/** Flush pending events (bootstrap fatal path before `process.exit`). */
export async function flushErrorTracking(
  timeoutMs: number = 2000,
): Promise<void> {
  if (!enabled) return;
  try {
    await Sentry.flush(timeoutMs);
  } catch {
    // Best-effort only; the structured log line already recorded the error.
  }
}
