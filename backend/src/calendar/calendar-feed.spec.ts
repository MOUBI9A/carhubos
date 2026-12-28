import { calendarFeed, fold, shortName } from './calendar-feed';

const rental = (over: Partial<Parameters<typeof calendarFeed>[1][number]> = {}) => ({
  id: 'b1',
  startDate: new Date('2027-01-04T09:00:00.000Z'),
  endDate: new Date('2027-01-07T09:00:00.000Z'),
  status: 'APPROVED',
  car: { brand: 'Dacia', model: 'Logan', licensePlate: '12345-A-6' },
  customer: { firstName: 'Sofia', lastName: 'Navarro' },
  ...over,
});
const now = new Date('2027-01-01T08:00:00.000Z');

describe('The calendar link of an agency', () => {
  it('writes one day event for each rental, the day the car comes back included', () => {
    const file = calendarFeed('Atlas Rent', [rental()], 'fr', now);
    expect(file.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(file).toContain('UID:b1@carhub.codes');
    expect(file).toContain('DTSTART;VALUE=DATE:20270104');
    expect(file).toContain('DTEND;VALUE=DATE:20270108');
    expect(file).toContain('SUMMARY:Dacia Logan\\, Sofia N.');
    expect(file).toContain('DESCRIPTION:12345-A-6\\nConfirmée');
    expect(file.split('BEGIN:VEVENT')).toHaveLength(2);
  });

  it('says little about the client: a first name and one letter', () => {
    expect(shortName({ firstName: ' Youssef ', lastName: 'el amrani' })).toBe('Youssef E.');
    expect(shortName({ firstName: 'Sara', lastName: '' })).toBe('Sara');
    const file = calendarFeed('A', [rental()], 'en', now);
    expect(file).not.toContain('Navarro');
    expect(file).toContain('Confirmed');
  });

  it('keeps commas, semicolons and new lines from breaking the file', () => {
    const file = calendarFeed('Rent; Cars, Agadir', [rental({ car: { brand: 'A,B', model: 'C;D', licensePlate: 'x\ny' } })], 'fr', now);
    expect(file).toContain('X-WR-CALNAME:CarHub\\, Rent\\; Cars\\, Agadir');
    expect(file).toContain('SUMMARY:A\\,B C\\;D\\, Sofia N.');
    expect(file).toContain('DESCRIPTION:x\\ny\\nConfirmée');
  });

  it('cuts a long line after 75 bytes, also with Arabic letters', () => {
    const line = `SUMMARY:${'سيارة '.repeat(30)}`;
    const parts = fold(line).split('\r\n');
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(Buffer.byteLength(p)).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(line);
  });

  it('writes where and at what hour the car is given and taken back, when the team wrote it', () => {
    const file = calendarFeed('A', [rental({ givePlace: 'Mohammed V airport, terminal 1', giveTime: '14:30', backTime: '09:00' })], 'en', now).replace(/\r\n /g, '');
    expect(file).toContain('LOCATION:Mohammed V airport\\, terminal 1');
    expect(file).toContain('Car given: 14:30\\, Mohammed V airport\\, terminal 1');
    expect(file).toContain('Car back: 09:00');
    expect(calendarFeed('A', [rental()], 'en', now)).not.toContain('LOCATION');
  });

  it('is an empty calendar when there is no rental', () => {
    expect(calendarFeed('A', [], 'ar', now)).not.toContain('VEVENT');
  });
});
