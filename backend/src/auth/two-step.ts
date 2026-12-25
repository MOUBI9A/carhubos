import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'crypto';

/**
 * The code of an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…):
 * six digits that change every 30 seconds (RFC 6238). Free, and it works without internet.
 */
const STEP = 30;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const keyFor = (use: string) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  // One key per use, so none of them can stand in for another.
  return Buffer.from(hkdfSync('sha256', secret, 'carhub', use, 32));
};

export function base32(bytes: Buffer): string {
  let bits = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  return (bits.match(/.{1,5}/g) ?? []).map((five) => ALPHABET[parseInt(five.padEnd(5, '0'), 2)]).join('');
}
export function fromBase32(text: string): Buffer {
  const bits = [...text].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

export const newSecret = () => base32(randomBytes(20));
export const stepOf = (now: number) => Math.floor(now / 1000 / STEP);

export function codeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac('sha1', fromBase32(secret)).update(counter).digest();
  const at = hash[19] & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const equal = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The step of a good code, or null. A clock may be 30 seconds wrong; a used code is refused. */
export function matchCode(secret: string, code: string, last: number | null, now = Date.now()): number | null {
  const today = stepOf(now);
  for (const step of [today, today - 1, today + 1]) {
    if (equal(codeAt(secret, step), code) && (last === null || step > last)) return step;
  }
  return null;
}

export function lockText(text: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFor('two-step-secret'), iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}
export function openText(locked: string): string {
  const raw = Buffer.from(locked, 'base64url');
  const open = createDecipheriv('aes-256-gcm', keyFor('two-step-secret'), raw.subarray(0, 12));
  open.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([open.update(raw.subarray(28)), open.final()]).toString('utf8');
}

/** Letters and digits that nobody mixes up: no 0, O, 1, I, L. */
const CLEAR = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newEmergencyCodes = (n = 8) => Array.from({ length: n }, () => Array.from({ length: 10 }, (_, i) => (i === 5 ? '-' : '') + CLEAR[randomInt(CLEAR.length)]).join(''));
export const hashEmergencyCode = (code: string) => createHmac('sha256', keyFor('two-step-emergency')).update(code.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('base64url');

/** Shows that the password was right a moment ago. It opens nothing by itself. */
export function makeTicket(userId: string, now = Date.now()): string {
  const text = `${userId}.${now + 5 * 60_000}`;
  return `${text}.${createHmac('sha256', keyFor('two-step-ticket')).update(text).digest('base64url')}`;
}
export function readTicket(ticket: string, now = Date.now()): string | null {
  const [userId, end, signature] = ticket.split('.');
  if (!userId || !end || !signature) return null;
  const good = createHmac('sha256', keyFor('two-step-ticket')).update(`${userId}.${end}`).digest('base64url');
  return equal(good, signature) && Number(end) > now ? userId : null;
}
