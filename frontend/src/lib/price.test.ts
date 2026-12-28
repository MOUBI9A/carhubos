import { describe, expect, it } from 'vitest';
import { extraKm, extraPrice, NO_RULES, quote, readRules } from './price';

const rules = (r: object) => ({ ...NO_RULES, ...r });

describe('the price of a rental', () => {
  it('is days × price when the agency has no rules', () => {
    expect(quote(280, '2026-12-26', '2026-12-29')).toEqual({ days: 3, base: 840, busy: 0, off: 0, saved: 0, total: 840 });
    expect(quote(99.5, '2026-12-26', '2026-12-29').total).toBe(298.5);
  });

  it('is lower for a week and lower again for a month', () => {
    const r = rules({ weekOff: 10, monthOff: 20 });
    expect(quote(300, '2026-03-02', '2026-03-08', r).total).toBe(1800); // 6 days: nothing changes
    expect(quote(300, '2026-03-02', '2026-03-09', r)).toMatchObject({ days: 7, off: 10, total: 1890, saved: 210 });
    expect(quote(300, '2026-03-01', '2026-03-31', r)).toMatchObject({ days: 30, off: 20, total: 7200 });
  });

  it('never makes a month dearer than a week', () => {
    expect(quote(300, '2026-03-01', '2026-03-31', rules({ weekOff: 15 })).off).toBe(15);
  });

  it('counts weekends and seasons day by day', () => {
    // Friday 3 July → Monday 6 July 2026: Friday, Saturday, Sunday.
    const r = rules({ weekendUp: 10, seasons: [{ name: 'Summer', from: '07-04', to: '08-31', up: 20 }] });
    expect(quote(100, '2026-07-03', '2026-07-06', r)).toMatchObject({ base: 300, busy: 60, total: 360 }); // 100 + 130 + 130
  });

  it('understands a season that crosses the new year', () => {
    const r = rules({ seasons: [{ name: 'Holidays', from: '12-20', to: '01-05', up: 50 }] });
    expect(quote(100, '2026-12-31', '2027-01-02', r).total).toBe(300);
    expect(quote(100, '2026-12-10', '2026-12-12', r).total).toBe(200);
  });

  it('gives whole dirhams when a rule is used', () => {
    expect(quote(333, '2026-03-02', '2026-03-09', rules({ weekOff: 7 })).total).toBe(2168);
  });
});

describe('what the database holds', () => {
  it('becomes full, safe rules', () => {
    expect(readRules(null)).toEqual(NO_RULES);
    expect(readRules({ weekOff: '12', monthOff: 500, kmPerDay: -4, seasons: [{ from: '13-40', to: '01-01', up: 5 }, { name: 'x', from: '07-01', to: '08-31', up: 20 }], extras: { CHILD_SEAT: { price: 50, per: 'DAY' }, LATE: { price: 9 }, AIRPORT: { price: 0 } } })).toEqual({
      ...NO_RULES,
      weekOff: 12,
      monthOff: 90,
      seasons: [{ name: 'x', from: '07-01', to: '08-31', up: 20 }],
      extras: { CHILD_SEAT: { price: 50, per: 'DAY' } },
    });
  });
});

describe('extras and kilometers', () => {
  it('counts per day or once', () => {
    expect(extraPrice({ price: 50, per: 'DAY' }, 4)).toBe(200);
    expect(extraPrice({ price: 150, per: 'ONCE' }, 4)).toBe(150);
  });
  it('counts only the kilometers over the limit', () => {
    const r = rules({ kmPerDay: 200, kmPrice: 1.5 });
    expect(extraKm(10_000, 10_700, 3, r)).toEqual({ km: 100, price: 150 });
    expect(extraKm(10_000, 10_500, 3, r)).toEqual({ km: 0, price: 0 });
    expect(extraKm(10_000, 99_000, 3, rules({ kmPrice: 2 }))).toEqual({ km: 0, price: 0 });
  });
});
