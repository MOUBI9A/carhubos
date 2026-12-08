// MFA encryption derives its key lazily from MFA_ENCRYPTION_KEY ?? JWT_SECRET
// at call time (no import-time throw here), but set both before use.
process.env.JWT_SECRET = 'test-jwt-secret-fixed-2026';
delete process.env.MFA_ENCRYPTION_KEY;

import {
  base32Decode,
  base32Encode,
  buildOtpauthUri,
  computeMfaRequiredFrom,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecretBase32,
  hashRecoveryCode,
  isMfaEnrollmentRequired,
  isTotpEnabled,
  normalizeRecoveryCode,
  verifyTotpCode,
} from './totp.util';

/**
 * P1-04 Slice 2 — RFC 6238 test vectors (SHA-1, secret is the ASCII
 * string "12345678901234567890", well-known vectors) + base32 (RFC 4648)
 * + secret-at-rest encryption + grace helpers.
 */
describe('RFC 6238 TOTP vectors (SHA-1, 8 digits)', () => {
  const secretB32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  // SHA-1 column of RFC 6238 Appendix B (cross-checked with an
  // independent Python hmac/hashlib computation).
  const vectors: Array<[number, string]> = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ];

  it.each(vectors)('t=%ds → %s', (seconds, expected) => {
    expect(
      generateTotpCode(secretB32, { digits: 8, nowMs: seconds * 1000 }),
    ).toBe(expected);
  });

  it('6-digit truncation of the t=59 vector is 287082', () => {
    expect(generateTotpCode(secretB32, { nowMs: 59 * 1000 })).toBe('287082');
  });

  it('counter overload matches the time overload', () => {
    expect(generateTotpCode(secretB32, 1)).toBe('287082');
  });
});

describe('base32 encode/decode', () => {
  it('encodes the RFC 4226 seed to the known base32 form', () => {
    expect(base32Encode(Buffer.from('12345678901234567890', 'ascii'))).toBe(
      'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
    );
  });

  it('round-trips generated secrets', () => {
    const bytes = Buffer.from('12345678901234567890', 'ascii');
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    const secret = generateTotpSecretBase32();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
  });

  it('decode tolerates lowercase, padding and spaces', () => {
    expect(
      base32Decode('gezdgnbv gy3tqojqgezdgnbvgy3tqojq======'),
    ).toEqual(Buffer.from('12345678901234567890', 'ascii'));
  });

  it('rejects invalid characters', () => {
    expect(() => base32Decode('NOT-BASE32-0189')).toThrow();
  });
});

describe('verifyTotpCode window + replay', () => {
  const secretB32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const nowMs = 59 * 1000; // step 1

  it('accepts the current step code', () => {
    const code = generateTotpCode(secretB32, { nowMs });
    expect(verifyTotpCode({ secretBase32: secretB32, code, nowMs })).not.toBeNull();
  });

  it('accepts ±1 step codes (clock skew window)', () => {
    const prev = generateTotpCode(secretB32, { nowMs: 29 * 1000 });
    const next = generateTotpCode(secretB32, { nowMs: 89 * 1000 });
    expect(verifyTotpCode({ secretBase32: secretB32, code: prev, nowMs })).not.toBeNull();
    expect(verifyTotpCode({ secretBase32: secretB32, code: next, nowMs })).not.toBeNull();
  });

  it('rejects codes 2 steps away', () => {
    const laterMs = 119 * 1000; // step 3
    const twoStepsAgo = generateTotpCode(secretB32, { nowMs: 59 * 1000 }); // step 1
    expect(
      verifyTotpCode({ secretBase32: secretB32, code: twoStepsAgo, nowMs: laterMs }),
    ).toBeNull();
  });

  it('rejects replay: code whose step <= lastUsedStep', () => {
    const code = generateTotpCode(secretB32, { nowMs });
    const currentStep = 1;
    expect(
      verifyTotpCode({
        secretBase32: secretB32,
        code,
        nowMs,
        lastUsedStep: currentStep,
      }),
    ).toBeNull();
    // …but the NEXT step's code is still accepted after a success.
    const nextCode = generateTotpCode(secretB32, { nowMs: 89 * 1000 });
    expect(
      verifyTotpCode({
        secretBase32: secretB32,
        code: nextCode,
        nowMs: 89 * 1000,
        lastUsedStep: currentStep,
      }),
    ).toEqual({ matchedStep: 2 });
  });

  it('rejects wrong and malformed codes', () => {
    expect(
      verifyTotpCode({ secretBase32: secretB32, code: '000000', nowMs }),
    ).toBeNull();
    expect(
      verifyTotpCode({ secretBase32: secretB32, code: '12345', nowMs }),
    ).toBeNull();
    expect(
      verifyTotpCode({ secretBase32: secretB32, code: 'abcdef', nowMs }),
    ).toBeNull();
  });
});

describe('secret encryption at rest (AES-256-GCM)', () => {
  it('round-trips and never contains the plaintext', () => {
    const secret = generateTotpSecretBase32();
    const stored = encryptTotpSecret(secret);
    expect(stored).toMatch(/^v1\./);
    expect(stored).not.toContain(secret);
    expect(decryptTotpSecret(stored)).toBe(secret);
  });

  it('uses a fresh IV per encryption', () => {
    const secret = generateTotpSecretBase32();
    expect(encryptTotpSecret(secret)).not.toBe(encryptTotpSecret(secret));
  });

  it('fails closed when the key source rotates (GCM auth tag)', () => {
    const secret = generateTotpSecretBase32();
    const stored = encryptTotpSecret(secret);
    const original = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'a-completely-different-secret';
    try {
      expect(() => decryptTotpSecret(stored)).toThrow();
    } finally {
      process.env.JWT_SECRET = original;
    }
  });

  it('a dedicated MFA_ENCRYPTION_KEY pins the key across JWT rotation', () => {
    process.env.MFA_ENCRYPTION_KEY = 'pinned-mfa-key';
    try {
      const secret = generateTotpSecretBase32();
      const stored = encryptTotpSecret(secret);
      process.env.JWT_SECRET = 'rotated-jwt-secret';
      expect(decryptTotpSecret(stored)).toBe(secret);
    } finally {
      delete process.env.MFA_ENCRYPTION_KEY;
      process.env.JWT_SECRET = 'test-jwt-secret-fixed-2026';
    }
  });
});

describe('recovery codes', () => {
  it('generates the requested count of unique XXXX-XXXX codes', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z2-7]{4}-[A-Z2-7]{4}$/);
    }
  });

  it('hashing is normalization-insensitive and matches SHA-256 precedent', () => {
    expect(normalizeRecoveryCode('ab12-cd34 ')).toBe('AB12CD34');
    expect(hashRecoveryCode('AB12-CD34')).toBe(hashRecoveryCode('ab12cd34'));
    const crypto = require('crypto');
    expect(hashRecoveryCode('AB12CD34')).toBe(
      crypto.createHash('sha256').update('AB12CD34').digest('hex'),
    );
  });
});

describe('otpauth URI', () => {
  it('builds the otpauth://totp URI with issuer + params', () => {
    const uri = buildOtpauthUri({
      secretBase32: 'GEZDGNBVGY3TQOJQ',
      account: 'owner@example.com',
      issuer: 'Fider',
    });
    expect(uri).toContain('otpauth://totp/');
    expect(uri).toContain('secret=GEZDGNBVGY3TQOJQ');
    expect(uri).toContain('issuer=Fider');
    expect(uri).toContain('owner%40example.com');
  });
});

describe('grace / required semantics (founder decisions 2026-12-08)', () => {
  const now = new Date('2026-12-08T12:00:00Z');

  it('ROOT_ADMIN unenrolled is required immediately (no grace)', () => {
    expect(isMfaEnrollmentRequired({ role: 'ROOT_ADMIN' }, now)).toBe(true);
  });

  it('OWNER unenrolled with no anchor yet is in grace', () => {
    expect(isMfaEnrollmentRequired({ role: 'OWNER' }, now)).toBe(false);
  });

  it('OWNER is required once mfaRequiredFrom has passed', () => {
    expect(
      isMfaEnrollmentRequired(
        { role: 'OWNER', mfaRequiredFrom: new Date('2026-12-01T00:00:00Z') },
        now,
      ),
    ).toBe(true);
    expect(
      isMfaEnrollmentRequired(
        { role: 'OWNER', mfaRequiredFrom: new Date('2027-01-01T00:00:00Z') },
        now,
      ),
    ).toBe(false);
  });

  it('computeMfaRequiredFrom defaults to +30 days', () => {
    const from = computeMfaRequiredFrom(now);
    expect(from.getTime() - now.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it('non-privileged and already-enrolled users', () => {
    expect(isMfaEnrollmentRequired({ role: 'AGENT' }, now)).toBe(false);
    expect(isTotpEnabled({ totpEnabledAt: now })).toBe(true);
    expect(isTotpEnabled({ totpEnabledAt: null })).toBe(false);
    expect(
      isMfaEnrollmentRequired({ role: 'AGENT', totpEnabledAt: now }, now),
    ).toBe(false);
  });
});
