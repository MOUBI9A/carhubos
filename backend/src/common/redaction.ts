/**
 * Log/audit redaction helpers (P1-06 Slice 0).
 *
 * Call sites must never interpolate raw emails, phone numbers, license
 * plates, message/email bodies, storage paths, outbound webhook URLs or
 * env/config values into logs. These helpers produce coded or truncated
 * forms that keep logs diagnosable without carrying the PII itself.
 *
 * `scrubAuditState` is the last line of defence for AuditLogsService:
 * before/after snapshots are walked recursively and sensitive keys
 * (email/name/phone/plate/body/token-ish/secret-ish/url/path) are dropped
 * at any depth, while remaining free-text strings are pattern-scrubbed.
 * Non-sensitive numeric/boolean/Decimal values are preserved so audit
 * snapshots stay useful (e.g. a car's pricePerDay).
 */

export const REDACTED_EMAIL = '[redacted-email]';
export const REDACTED_PHONE = '[redacted-phone]';
export const REDACTED_PLATE = '[redacted-plate]';
export const REDACTED_URL = '[redacted-url]';
export const REDACTED_STORAGE_PATH = '[redacted-storage-path]';
export const REDACTED_TOKEN = '[redacted-token]';

/** Phone mask following the existing guardian pattern (`••••5678`). */
export function maskPhone(value?: string | null): string {
  if (!value) return REDACTED_PHONE;
  const prefix = /^whatsapp:/i.test(value) ? 'whatsapp:' : '';
  const digits = value.replace(/^whatsapp:/i, '').replace(/\D/g, '');
  if (digits.length < 4) return REDACTED_PHONE;
  return `${prefix}***${digits.slice(-4)}`;
}

export function redactEmail(_value?: string | null): string {
  return REDACTED_EMAIL;
}

export function redactPlate(_value?: string | null): string {
  return REDACTED_PLATE;
}

/** Scheme + host only: path/query/userinfo may carry credentials or tenant routes. */
export function redactUrl(value?: string | null): string {
  if (!value) return REDACTED_URL;
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}`;
  } catch {
    return REDACTED_URL;
  }
}

/**
 * Storage paths embed agency/user ids and the original filename
 * (`${agencyId}/${uuid}-${filename}`). Log bucket + extension only.
 */
export function redactStoragePath(
  path?: string | null,
  bucket?: string,
): string {
  const parts = [REDACTED_STORAGE_PATH];
  if (bucket) parts.push(`bucket=${bucket}`);
  const lastSegment = path?.split('/').pop() ?? '';
  const ext = lastSegment.match(/\.([a-zA-Z0-9]{1,10})$/);
  if (ext) parts.push(`ext=.${ext[1].toLowerCase()}`);
  return parts.join(' ');
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const WHATSAPP_PHONE_RE = /whatsapp:\+?[\d\s.-]+/gi;
const URL_RE = /https?:\/\/[^\s"'<>]+/gi;
const JWT_RE = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const BEARER_RE = /\bBearer\s+[^\s"']+/gi;
const SECRET_ASSIGNMENT_RE =
  /\b(password|passwd|secret|token|api[-_]?key|authorization|cookie)\b(\s*[:=]\s*)[^\s,;]+/gi;
const STORAGE_PATH_RE =
  /(?:[A-Za-z0-9._-]+\/)+[A-Za-z0-9._-]+\.[A-Za-z0-9]{1,10}\b/g;
const PHONE_LIKE_RE = /\+?\d[\d\s.-]{7,}\d/g;

/**
 * Pattern-scrub free text (provider error bodies, audit reason/note
 * strings). Removes emails, phone-shaped numbers (9–15 digits, so dates
 * and short ids survive), URLs beyond scheme+host, storage-path-shaped
 * strings, JWTs, bearer tokens and `key=value` secret assignments.
 */
export function redactText(value: string): string {
  if (!value) return value;
  return value
    .replace(JWT_RE, REDACTED_TOKEN)
    .replace(BEARER_RE, `Bearer ${REDACTED_TOKEN}`)
    .replace(SECRET_ASSIGNMENT_RE, (_m, key: string, sep: string) => `${key}${sep}${REDACTED_TOKEN}`)
    .replace(URL_RE, (m) => redactUrl(m))
    .replace(WHATSAPP_PHONE_RE, REDACTED_PHONE)
    .replace(EMAIL_RE, REDACTED_EMAIL)
    .replace(PHONE_LIKE_RE, (m) => {
      const digits = m.replace(/\D/g, '');
      return digits.length >= 9 && digits.length <= 15 ? REDACTED_PHONE : m;
    })
    .replace(STORAGE_PATH_RE, REDACTED_STORAGE_PATH);
}

function isSensitiveAuditKey(key: string): boolean {
  const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return (
    k.includes('password') ||
    k.includes('passwd') ||
    k.includes('token') ||
    k.includes('secret') ||
    k.includes('apikey') ||
    k.includes('authorization') ||
    k.includes('cookie') ||
    k.includes('hash') ||
    k.includes('signature') ||
    k.includes('email') ||
    k.includes('phone') ||
    k.includes('whatsapp') ||
    k === 'mobile' ||
    k.includes('mobilenumber') ||
    k === 'recipient' ||
    k.includes('plate') ||
    k === 'name' ||
    k.endsWith('name') ||
    k === 'body' ||
    k.endsWith('body') ||
    k === 'html' ||
    k === 'text' ||
    k === 'subject' ||
    k === 'message' ||
    k.includes('storagepath') ||
    k.endsWith('url') ||
    k.includes('identitynumber') ||
    k.includes('passport')
  );
}

/**
 * Recursively scrub an audit before/after snapshot. Sensitive keys are
 * dropped at any depth; remaining strings are pattern-scrubbed.
 * Prisma Decimal values (objects exposing `toNumber`) are preserved
 * as-is so JSON output keeps its previous shape.
 */
export function scrubAuditState(value: unknown): unknown {
  if (typeof value === 'string') return redactText(value);
  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return value;
  }
  if (value instanceof Date) return value;
  if (Buffer.isBuffer(value)) return '[redacted-binary]';
  if (Array.isArray(value)) return value.map((item) => scrubAuditState(item));
  if (typeof value === 'object') {
    if (typeof (value as { toNumber?: unknown }).toNumber === 'function') {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveAuditKey(key)) continue;
      out[key] = scrubAuditState(val);
    }
    return out;
  }
  return value;
}

/** The private links of a contract, an estimate, a bill, a review and a calendar are a key: they never stand in a log. */
export const safePath = (path: string) => path.replace(/(\/public\/(?:contracts|estimates|bills|reviews|calendar)\/)[^/]+/, '$1…');
