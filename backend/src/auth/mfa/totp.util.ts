/**
 * P1-04 Slice 2 — TOTP primitives (design PR #60 §3.1/§5.1/§5.2).
 *
 * Zero new dependencies, per the slice constraints: RFC 6238 TOTP
 * (HMAC-SHA1) and RFC 4648 base32 are implemented directly on
 * `node:crypto`, and recovery-code hashing follows the existing
 * `hashToken` precedent in auth.service.ts (SHA-256 of the raw value,
 * plaintext never stored).
 *
 * Secret-at-rest: design §3.1 asks for a dedicated `MFA_ENCRYPTION_KEY`,
 * but no encryption util/variable exists on main yet, so this slice
 * derives the AES-256-GCM key as SHA-256(`MFA_ENCRYPTION_KEY` ??
 * `JWT_SECRET`). Operators can pin `MFA_ENCRYPTION_KEY` to decouple it.
 *
 * ROTATION CAVEAT: if the derived source secret rotates (JWT_SECRET
 * rotation while no MFA_ENCRYPTION_KEY is pinned), every stored TOTP
 * secret becomes undecryptable and affected users must re-enrol
 * (break-glass, design §5.4). Pin MFA_ENCRYPTION_KEY in production if
 * JWT_SECRET rotation independence is required.
 */
import * as crypto from 'crypto';

// ─── Base32 (RFC 4648), padding-free on encode, tolerant on decode ─────────

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const normalized = input.replace(/[\s-]/g, '').toUpperCase().replace(/=+$/, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of normalized) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) {
      throw new Error(`Invalid base32 character: ${char}`);
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

// ─── TOTP (RFC 6238, HMAC-SHA1, 30s step, ±1 step window) ─────────────────

/** Fresh per-user TOTP secret: 20 random bytes (160-bit), base32-encoded. */
export function generateTotpSecretBase32(): string {
  return base32Encode(crypto.randomBytes(20));
}

function hotpCode(secret: Buffer, counter: number, digits: number): string {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = crypto
    .createHmac('sha1', secret)
    .update(counterBuffer)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

export interface TotpOptions {
  digits?: number;
  stepSeconds?: number;
  /** Current time in ms since epoch; injectable for tests/vectors. */
  nowMs?: number;
}

export function generateTotpCode(
  secretBase32: string,
  counterOrOptions?: number | TotpOptions,
  maybeOptions?: TotpOptions,
): string {
  const options: TotpOptions =
    typeof counterOrOptions === 'number'
      ? { nowMs: counterOrOptions * 30_000, ...(maybeOptions ?? {}) }
      : (counterOrOptions ?? {});
  const digits = options.digits ?? 6;
  const stepSeconds = options.stepSeconds ?? 30;
  const nowMs = options.nowMs ?? Date.now();
  const counter = Math.floor(nowMs / 1000 / stepSeconds);
  return hotpCode(base32Decode(secretBase32), counter, digits);
}

export interface VerifyTotpResult {
  matchedStep: number;
}

/**
 * Verify a user-submitted code against the ±1-step window.
 *
 * Replay protection (design §3.1): when `lastUsedStep` is given, a code
 * matching a step <= lastUsedStep is rejected even inside the window —
 * the caller persists the returned `matchedStep` on success.
 */
export function verifyTotpCode(args: {
  secretBase32: string;
  code: string;
  lastUsedStep?: number | null;
  window?: number;
  nowMs?: number;
}): VerifyTotpResult | null {
  const trimmed = args.code.replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(trimmed)) {
    return null;
  }
  const window = args.window ?? 1;
  const nowMs = args.nowMs ?? Date.now();
  const currentStep = Math.floor(nowMs / 1000 / 30);
  const secret = base32Decode(args.secretBase32);
  for (let offset = 0; offset <= window; offset++) {
    const candidates = offset === 0 ? [currentStep] : [currentStep - offset, currentStep + offset];
    for (const step of candidates) {
      if (step < 0) continue;
      if (args.lastUsedStep != null && step <= args.lastUsedStep) continue;
      const expected = hotpCode(secret, step, 6);
      const a = Buffer.from(expected);
      const b = Buffer.from(trimmed);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return { matchedStep: step };
      }
    }
  }
  return null;
}

export function totpStepAt(nowMs: number): number {
  return Math.floor(nowMs / 1000 / 30);
}

/** otpauth:// enrolment URI (design §5.2). QR rendering is deferred. */
export function buildOtpauthUri(args: {
  secretBase32: string;
  account: string;
  issuer?: string;
}): string {
  const issuer = args.issuer ?? process.env.MFA_ISSUER ?? 'Fider';
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(args.account)}`;
  const query = new URLSearchParams({
    secret: args.secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

// ─── Secret encryption at rest (AES-256-GCM) ────────────────────────────────

function deriveMfaEncryptionKey(): Buffer {
  const source = process.env.MFA_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!source) {
    throw new Error(
      'MFA_ENCRYPTION_KEY or JWT_SECRET environment variable is not set. Refusing to encrypt TOTP secrets with a default key.',
    );
  }
  // SHA-256 of the source secret is exactly 32 bytes = AES-256 key.
  return crypto.createHash('sha256').update(source).digest();
}

/** Stored format: `v1.<iv b64>.<auth tag b64>.<ciphertext b64>`. */
export function encryptTotpSecret(secretBase32: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveMfaEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(secretBase32, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join('.');
}

export function decryptTotpSecret(stored: string): string {
  const [version, ivB64, tagB64, ciphertextB64] = stored.split('.');
  if (version !== 'v1' || !ivB64 || !tagB64 || !ciphertextB64) {
    throw new Error('Malformed stored TOTP secret.');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    deriveMfaEncryptionKey(),
    Buffer.from(ivB64, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextB64, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

// ─── Recovery codes (design §5.4: 8–10 codes, shown once, hashed at rest) ──

export const RECOVERY_CODE_COUNT = 10;

export function normalizeRecoveryCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase();
}

/** SHA-256 of the normalized code — same pattern as AuthService.hashToken. */
export function hashRecoveryCode(code: string): string {
  return crypto
    .createHash('sha256')
    .update(normalizeRecoveryCode(code))
    .digest('hex');
}

export function generateRecoveryCodes(count: number = RECOVERY_CODE_COUNT): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    // 5 random bytes -> 8 base32 chars, displayed as XXXX-XXXX.
    const raw = base32Encode(crypto.randomBytes(5));
    codes.add(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return [...codes];
}

// ─── Privileged-role gating + OWNER grace (founder decisions 2026-12-08) ───

export const PRIVILEGED_MFA_ROLES = ['ROOT_ADMIN', 'OWNER'] as const;

export function getMfaEnrollmentGraceDays(): number {
  const parsed = Number(process.env.MFA_ENROLLMENT_GRACE_DAYS ?? 30);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 30;
}

export interface MfaUserLike {
  role?: string | null;
  totpEnabledAt?: Date | string | null;
  mfaRequiredFrom?: Date | string | null;
}

export function isTotpEnabled(user: MfaUserLike): boolean {
  return !!user.totpEnabledAt;
}

/**
 * Whether this user must complete MFA before receiving a full session.
 *
 * - Non-privileged roles: never (design §4 Phase 1/2 scope).
 * - Already enrolled: yes (second step at login).
 * - ROOT_ADMIN unenrolled: yes, immediately (design §4 Phase 1 step 1 —
 *   no grace for the founder account).
 * - OWNER unenrolled: only once the persisted `mfaRequiredFrom` anchor
 *   (first post-deploy login + MFA_ENROLLMENT_GRACE_DAYS, default 30) has
 *   passed. A null anchor means "not armed yet" → still in grace; the
 *   login path arms it. This is the `requiredFrom` semantics of design
 *   §4 Phase 2/§5.2 step 1 ("mandatory after a founder-set grace period").
 */
export function isMfaEnrollmentRequired(
  user: MfaUserLike,
  now: Date = new Date(),
): boolean {
  if (!(PRIVILEGED_MFA_ROLES as readonly string[]).includes(user.role ?? '')) {
    return false;
  }
  if (isTotpEnabled(user)) {
    return true;
  }
  if (user.role === 'ROOT_ADMIN') {
    return true;
  }
  if (!user.mfaRequiredFrom) {
    return false;
  }
  return now.getTime() >= new Date(user.mfaRequiredFrom).getTime();
}

/** Grace anchor for an OWNER: now + MFA_ENROLLMENT_GRACE_DAYS (default 30). */
export function computeMfaRequiredFrom(
  now: Date = new Date(),
  graceDays: number = getMfaEnrollmentGraceDays(),
): Date {
  return new Date(now.getTime() + graceDays * 24 * 60 * 60 * 1000);
}

// ─── Verify lockout (design §5.2 step 3 / §2 T8) ────────────────────────────

export function getMfaMaxFailedAttempts(): number {
  const parsed = Number(process.env.MFA_MAX_FAILED_ATTEMPTS ?? 5);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 5;
}

export function getMfaLockoutMinutes(): number {
  const parsed = Number(process.env.MFA_LOCKOUT_MINUTES ?? 15);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 15;
}

export function isMfaLockedOut(
  user: { totpLockedUntil?: Date | string | null },
  now: Date = new Date(),
): boolean {
  return !!user.totpLockedUntil && now.getTime() < new Date(user.totpLockedUntil).getTime();
}
