import { hadTheCar } from './fines.service';
import { fromMorocco, moroccoDay } from './morocco-time';

const day = (d: string) => new Date(`${d}T00:00:00.000Z`);
const rental = (over = {}) => ({ startDate: day('2026-12-10'), endDate: day('2026-12-15'), leftAt: null, backAt: null, status: 'COMPLETED', ...over });

describe('the hour of a fine', () => {
  it('is the hour in Morocco', () => {
    // One hour ahead of UTC in the summer of 2026.
    expect(fromMorocco('2026-07-10T18:30').toISOString()).toBe('2026-07-10T17:30:00.000Z');
    expect(moroccoDay(new Date('2026-07-10T23:30:00.000Z'))).toBe('2026-07-11');
  });
});

describe('who had the car', () => {
  it('uses the real hours when they are known', () => {
    const b = rental({ leftAt: new Date('2026-12-10T09:00:00Z'), backAt: new Date('2026-12-15T10:00:00Z') });
    expect(hadTheCar(b, new Date('2026-12-10T08:59:00Z'))).toBe(false);
    expect(hadTheCar(b, new Date('2026-12-10T09:01:00Z'))).toBe(true);
    expect(hadTheCar(b, new Date('2026-12-15T10:01:00Z'))).toBe(false);
  });
  it('uses the days of the booking for older rentals', () => {
    expect(hadTheCar(rental(), fromMorocco('2026-12-15T20:00'))).toBe(true);
    expect(hadTheCar(rental(), fromMorocco('2026-12-16T08:00'))).toBe(false);
  });
  it('a car that is still out belongs to the client, also after the planned day', () => {
    expect(hadTheCar(rental({ status: 'OVERDUE' }), fromMorocco('2026-12-20T08:00'))).toBe(true);
  });
});
