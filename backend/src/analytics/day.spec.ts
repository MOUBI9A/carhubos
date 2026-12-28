import { carsOutPerDay, dayKey, dayRange, lastTwelveMonths, shiftDay } from './day';

describe('agency days', () => {
  it('uses the day of the given time zone, not of the server', () => {
    expect(dayKey(new Date('2026-12-24T23:30:00Z'), 'Asia/Tokyo')).toBe('2026-12-25');
    expect(dayKey(new Date('2026-12-24T02:00:00Z'), 'America/New_York')).toBe('2026-12-23');
    expect(dayKey(new Date('2026-12-24T10:00:00Z'))).toBe('2026-12-24');
  });

  it('moves over month and year ends', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayRange('2028-02-28', 3)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
  });

  it('lists twelve months in real order, also across a new year', () => {
    const months = lastTwelveMonths('2027-03-05');
    expect(months[0]).toEqual({ key: '2026-04', month: 'APR' });
    expect(months[8]).toEqual({ key: '2026-12', month: 'DEC' });
    expect(months[11]).toEqual({ key: '2027-03', month: 'MAR' });
  });

  it('counts each car once per day and frees it on the day it comes back', () => {
    const at = (d: string) => new Date(`${d}T09:00:00Z`);
    const days = dayRange('2026-12-24', 4);
    expect(
      carsOutPerDay(days, [
        { carId: 'a', startDate: at('2026-12-23'), endDate: at('2026-12-26') },
        { carId: 'a', startDate: at('2026-12-26'), endDate: at('2026-12-27') },
        { carId: 'b', startDate: at('2026-12-25'), endDate: at('2026-12-25') },
      ]),
    ).toEqual([1, 2, 1, 0]);
  });
});
