import { base32, codeAt, fromBase32, hashEmergencyCode, lockText, makeTicket, matchCode, newEmergencyCodes, openText, readTicket, stepOf } from './two-step';

process.env.JWT_SECRET ??= 'test-secret';
const SECRET = base32(Buffer.from('12345678901234567890'));

describe('the code from the phone', () => {
  // The examples of RFC 6238, last six digits.
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ])('at %i seconds is %s', (seconds, code) => expect(codeAt(SECRET, stepOf(seconds * 1000))).toBe(code));

  it('reads base32 back', () => expect(fromBase32(SECRET).toString()).toBe('12345678901234567890'));

  it('accepts a clock that is 30 seconds wrong, not one minute', () => {
    const now = 1_800_000_000_000;
    const step = stepOf(now);
    expect(matchCode(SECRET, codeAt(SECRET, step - 1), null, now)).toBe(step - 1);
    expect(matchCode(SECRET, codeAt(SECRET, step + 1), null, now)).toBe(step + 1);
    expect(matchCode(SECRET, codeAt(SECRET, step - 2), null, now)).toBeNull();
  });

  it('never takes the same code twice, nor an older one', () => {
    const now = 1_800_000_000_000;
    const step = stepOf(now);
    expect(matchCode(SECRET, codeAt(SECRET, step), step, now)).toBeNull();
    expect(matchCode(SECRET, codeAt(SECRET, step - 1), step, now)).toBeNull();
  });
});

describe('what is written down', () => {
  it('locks the secret, a changed text does not open', () => {
    const locked = lockText(SECRET);
    expect(locked).not.toContain(SECRET);
    expect(openText(locked)).toBe(SECRET);
    expect(() => openText(`${locked.slice(0, -2)}${locked.endsWith('AA') ? 'BB' : 'AA'}`)).toThrow();
  });

  it('emergency codes: small letters and spaces are fine', () => {
    const [code] = newEmergencyCodes();
    expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(hashEmergencyCode(code.toLowerCase().replace('-', ' '))).toBe(hashEmergencyCode(code));
  });

  it('a ticket works for five minutes and only for its person', () => {
    const now = Date.now();
    const ticket = makeTicket('user-1', now);
    expect(readTicket(ticket, now + 4 * 60_000)).toBe('user-1');
    expect(readTicket(ticket, now + 6 * 60_000)).toBeNull();
    expect(readTicket(ticket.replace('user-1', 'user-2'), now)).toBeNull();
    expect(readTicket('x', now)).toBeNull();
  });
});
