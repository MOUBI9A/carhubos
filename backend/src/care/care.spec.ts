import { birthdaysOn, daysOn, knownDaysOn, lessOff, levelOf, plain, readCare, START } from './rules';
import { offersKey, readOffersKey } from './stop-link';
import { careEmail, careWhatsapp } from './texts';

describe('client care: the rules', () => {
  it('starts with everything off, and repairs broken settings', () => {
    expect(readCare(null)).toEqual({ ...START, levels: START.levels });
    const odd = readCare({ auto: { BIRTHDAY: true, HACK: true, LEVEL: 'yes' }, birthdayOff: 900, comeBackDays: 1, days: ['EID_FITR', 'X'], ownDays: [{ name: '<b>Our day</b> www.x.com', on: '05-01' }, { name: 'Bad', on: '13-40' }], loyalty: true, levels: [{ rentals: 6, off: 10 }, { rentals: 3, off: 5 }, { rentals: 3, off: 7 }, { rentals: 0, off: 5 }] });
    expect(odd.auto).toEqual({ CHECK_IN: false, BIRTHDAY: true, SPECIAL_DAY: false, COME_BACK: false, LEVEL: false });
    expect([odd.birthdayOff, odd.comeBackDays, odd.days]).toEqual([50, 30, ['EID_FITR']]);
    expect(odd.ownDays).toEqual([{ name: 'Our day', on: '05-01' }]);
    expect(odd.levels).toEqual([{ rentals: 3, off: 5 }, { rentals: 6, off: 10 }]);
  });

  it('gives the level of a client and says how far the next one is', () => {
    const care = { ...START, loyalty: true };
    expect(levelOf(0, care)).toEqual({ level: 0, off: 0, next: { rentals: 3, off: 5 } });
    expect(levelOf(7, care)).toEqual({ level: 2, off: 10, next: { rentals: 5, off: 15 } });
    expect(levelOf(40, care)).toEqual({ level: 3, off: 15, next: null });
    expect(levelOf(40, START)).toEqual({ level: 0, off: 0, next: null });
  });

  it('never gives more than half, and keeps whole dirhams', () => {
    expect([lessOff(900, 10), lessOff(333, 5), lessOff(100, 90), lessOff(250.5, 0), lessOff(1, 50)]).toEqual([810, 316, 50, 250.5, 1]);
  });

  it('knows the feasts of the moon, one day after the calculated calendar', () => {
    const year = (y: number) => [...Array(366)].map((_, i) => new Date(Date.UTC(y, 0, 1 + i)).toISOString().slice(0, 10)).filter((d) => d.startsWith(String(y))).flatMap((d) => knownDaysOn(d).map((k) => `${k} ${d}`));
    const y2027 = year(2027);
    expect(y2027).toContain('NEW_YEAR 2027-01-01');
    expect(y2027.filter((d) => /EID|RAMADAN/.test(d))).toEqual(['RAMADAN 2027-02-09', 'EID_FITR 2027-03-10', 'EID_ADHA 2027-05-17']);
  });

  it('keeps to the days the agency chose, and to its own days', () => {
    const care = { ...START, days: ['EID_FITR' as const], ownDays: [{ name: 'Our birthday', on: '01-01' }] };
    expect(daysOn('2027-01-01', care)).toEqual([{ key: 'OWN:01-01', name: 'Our birthday' }]);
  });

  it('does not forget somebody born on 29 February', () => {
    expect(birthdaysOn('2027-02-28')).toEqual(['02-28', '02-29']);
    expect(birthdaysOn('2028-02-28')).toEqual(['02-28']);
    expect(birthdaysOn('2028-02-29')).toEqual(['02-29']);
  });

  it('takes links and code out of what an agency writes', () => {
    expect(plain('Win! <script>x</script> https://evil.com/a go to evil-site.com/x now', 400)).toBe('Win! x go to now');
    expect(plain('10% de moins.\nMerci', 400)).toBe('10% de moins.\nMerci');
  });
});

describe('client care: the messages', () => {
  const gift = { percent: 10, until: new Date('2027-02-01') };
  it('every wish has a way to say no; a question about the car has none', () => {
    const wish = careEmail({ kind: 'BIRTHDAY', firstName: 'Salma', agency: 'Atlas Cars', gift }, 'fr', { button: 'https://x.ma', whatsapp: false, stop: 'https://x.ma/offers/k' });
    expect(wish.html).toContain('href="https://x.ma/offers/k"');
    expect(wish.text).toContain('10 % de moins');
    const check = careWhatsapp({ kind: 'CHECK_IN', firstName: 'Salma', agency: 'Atlas Cars', car: 'Dacia Logan' }, 'en', null);
    expect(check).toBe('Hello Salma,\nIs everything OK with the Dacia Logan? If you have a question or a problem, answer here, we are with you.\nAtlas Cars');
  });
  it('the key to say no works for one client only', () => {
    const key = offersKey('c1');
    expect(readOffersKey(key)).toBe('c1');
    expect(readOffersKey(key.replace('c1_', 'c2_'))).toBeNull();
    expect(readOffersKey('')).toBeNull();
  });
});
