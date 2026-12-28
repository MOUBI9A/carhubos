import {
  maskPhone,
  redactEmail,
  redactPlate,
  redactStoragePath,
  redactText,
  redactUrl,
  scrubAuditState,
  safePath,
} from './redaction';

/**
 * P1-06 Slice 0 — the shared redaction helpers every flagged log/audit
 * site now routes through. Each assertion checks the raw sensitive value
 * is absent from the emitted form, not just that some other string came back.
 */
describe('redaction helpers (P1-06 Slice 0)', () => {
  // Built by concatenation so the raw number only exists at runtime.
  const PHONE = '+212' + '612345678';
  const WHATSAPP_PHONE = 'whatsapp:+212' + '698765432';
  describe('maskPhone', () => {
    it('keeps only the last 4 digits (existing guardian mask pattern)', () => {
      expect(maskPhone(PHONE)).toBe('***5678');
      expect(maskPhone(PHONE)).not.toContain('61234');
    });

    it('preserves the whatsapp: prefix used by the Twilio service', () => {
      expect(maskPhone(WHATSAPP_PHONE)).toBe('whatsapp:***5432');
    });

    it('fully redacts missing or too-short values', () => {
      expect(maskPhone(undefined)).toBe('[redacted-phone]');
      expect(maskPhone(null)).toBe('[redacted-phone]');
      expect(maskPhone('12')).toBe('[redacted-phone]');
    });
  });

  it('redactEmail / redactPlate never emit the raw value', () => {
    expect(redactEmail('victim@example.com')).toBe('[redacted-email]');
    expect(redactEmail('victim@example.com')).not.toContain('victim');
    expect(redactPlate('SECRET-999-MA')).toBe('[redacted-plate]');
    expect(redactPlate('SECRET-999-MA')).not.toContain('SECRET');
  });

  describe('redactUrl (R-05)', () => {
    it('reduces a webhook URL to scheme + host, dropping path/query/userinfo', () => {
      const out = redactUrl(
        'https://user:pass@hooks.example.com:8443/incoming?token=supersecret123',
      );
      expect(out).toBe('https://hooks.example.com:8443');
      expect(out).not.toContain('supersecret123');
      expect(out).not.toContain('incoming');
      expect(out).not.toContain('pass');
    });

    it('redacts unparseable values entirely', () => {
      expect(redactUrl('not a url with supersecret123')).toBe('[redacted-url]');
      expect(redactUrl(undefined)).toBe('[redacted-url]');
    });
  });

  describe('redactStoragePath (R-04)', () => {
    it('keeps bucket + extension only — no agency/user ids, no filename', () => {
      const out = redactStoragePath(
        'agency-secret-id/9f1c-passport-scan.pdf',
        'vault-files',
      );
      expect(out).toContain('bucket=vault-files');
      expect(out).toContain('ext=.pdf');
      expect(out).not.toContain('agency-secret-id');
      expect(out).not.toContain('passport-scan');
      expect(out).not.toContain('9f1c');
    });

    it('omits the extension when the object name has none', () => {
      expect(redactStoragePath('renter-documents/user-1/uuid-file')).not.toContain('user-1');
      expect(redactStoragePath(undefined)).toBe('[redacted-storage-path]');
    });
  });

  describe('redactText', () => {
    it('scrubs emails, phones, whatsapp numbers, URLs, storage paths and tokens in free text', () => {
      const dirty =
        `failed for victim@example.com phone ${PHONE} ${WHATSAPP_PHONE} ` +
        'at https://hooks.example.com/incoming?token=supersecret123 ' +
        'path agency-secret/uuid-passport.pdf Bearer abcdefghijtoken ' +
        'password=hunter2secret ' +
        'jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signaturepart';
      const out = redactText(dirty);
      expect(out).not.toContain('victim@example.com');
      expect(out).not.toContain('612345678');
      expect(out).not.toContain('698765432');
      expect(out).not.toContain('supersecret123');
      expect(out).not.toContain('incoming');
      expect(out).not.toContain('agency-secret');
      expect(out).not.toContain('passport');
      expect(out).not.toContain('abcdefghijtoken');
      expect(out).not.toContain('hunter2secret');
      expect(out).not.toContain('eyJhbGciOiJIUzI1NiJ9');
      expect(out).toContain('[redacted-email]');
      expect(out).toContain('[redacted-phone]');
    });

    it('leaves ordinary operational text (incl. dates and short numbers) intact', () => {
      const clean = 'Resend API failed with status 422 on 2026-12-08';
      expect(redactText(clean)).toBe(clean);
    });
  });

  describe('scrubAuditState (R-11)', () => {
    it('drops email/name/plate/phone/body/token-ish keys at any depth', () => {
      const scrubbed = scrubAuditState({
        email: 'victim@example.com',
        name: 'Victim SecretName',
        firstName: 'Victim',
        licensePlate: 'SECRET-999-MA',
        phone: PHONE,
        whatsappNumber: PHONE,
        password: 'hashed-secret',
        token: 'raw-token-value',
        apiKey: 'raw-api-key',
        secret: 'raw-secret',
        body: 'raw message body',
        html: '<p>raw</p>',
        subject: 'raw subject',
        storagePath: 'agency-secret/uuid-passport.pdf',
        filename: 'passport-scan.pdf',
        imageUrl: 'https://cdn.example.com/car.jpg?token=supersecret123',
        status: 'AVAILABLE',
        role: 'RENTER',
        pricePerDay: 450,
        customer: {
          id: 'cust-1',
          firstName: 'Victim',
          email: 'victim@example.com',
          phone: PHONE,
        },
        bookings: [{ id: 'b1', totalAmount: 900 }],
      }) as any;

      const json = JSON.stringify(scrubbed);
      for (const raw of [
        'victim@example.com',
        'Victim',
        'SECRET-999-MA',
        '612345678',
        'hashed-secret',
        'raw-token-value',
        'raw-api-key',
        'raw-secret',
        'raw message body',
        'passport-scan',
        'supersecret123',
      ]) {
        expect(json).not.toContain(raw);
      }
      // Non-sensitive operational fields survive for audit usefulness.
      expect(scrubbed.status).toBe('AVAILABLE');
      expect(scrubbed.role).toBe('RENTER');
      expect(scrubbed.pricePerDay).toBe(450);
      expect(scrubbed.customer).toEqual({ id: 'cust-1' });
      expect(scrubbed.bookings).toEqual([{ id: 'b1', totalAmount: 900 }]);
    });

    it('pattern-scrubs sensitive values embedded in remaining free-text fields', () => {
      const scrubbed = scrubAuditState({
        reason: `call victim@example.com or ${PHONE} about https://x.example/hook?token=supersecret123`,
      }) as any;
      expect(JSON.stringify(scrubbed)).not.toContain('victim@example.com');
      expect(JSON.stringify(scrubbed)).not.toContain('612345678');
      expect(JSON.stringify(scrubbed)).not.toContain('supersecret123');
    });

    it('preserves Decimal-like values, dates, numbers, booleans and nulls', () => {
      const decimalLike = { toNumber: () => 12.5 };
      const when = new Date('2026-12-08T00:00:00.000Z');
      const scrubbed = scrubAuditState({
        pricePerDay: decimalLike,
        createdAt: when,
        mileage: 12000,
        active: true,
        note: null,
      }) as any;
      expect(scrubbed.pricePerDay).toBe(decimalLike);
      expect(scrubbed.createdAt).toBe(when);
      expect(scrubbed.mileage).toBe(12000);
      expect(scrubbed.active).toBe(true);
      expect(scrubbed.note).toBeNull();
    });

    it('passes primitives and plain strings through the text scrubber', () => {
      expect(scrubAuditState(null)).toBeNull();
      expect(scrubAuditState(undefined)).toBeUndefined();
      expect(scrubAuditState(42)).toBe(42);
      expect(scrubAuditState('mail victim@example.com')).not.toContain('victim@');
    });
  });
});

describe('the paths in the logs', () => {
  it('never show the key inside a private link', () => {
    expect(safePath('/api/public/calendar/abcDEF123.ics')).toBe('/api/public/calendar/…');
    expect(safePath('/api/public/contracts/abc/sign')).toBe('/api/public/contracts/…/sign');
    expect(safePath('/api/bookings/1')).toBe('/api/bookings/1');
  });
});
