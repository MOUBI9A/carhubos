import { describe, expect, it } from 'vitest';
import { addDays, bookingDays, isCarFree } from './availability';

const b = (startDate: string, endDate: string, status = 'APPROVED') => ({ carId: 'c', status, startDate, endDate });

describe('free cars', () => {
  it('counts days and moves over the new year', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(bookingDays('2026-12-30', '2027-01-02')).toBe(3);
  });
  it('lets a car leave again on the day it comes back', () => {
    expect(isCarFree('c', '2030-01-10', '2030-01-12', [b('2030-01-08', '2030-01-10')])).toBe(true);
    expect(isCarFree('c', '2030-01-08', '2030-01-10', [b('2030-01-10', '2030-01-12')])).toBe(true);
  });
  it('blocks overlapping days but not cancelled or other cars', () => {
    expect(isCarFree('c', '2030-01-09', '2030-01-11', [b('2030-01-08', '2030-01-10')])).toBe(false);
    expect(isCarFree('c', '2030-01-09', '2030-01-11', [b('2030-01-08', '2030-01-10', 'CANCELLED')])).toBe(true);
    expect(isCarFree('x', '2030-01-09', '2030-01-11', [b('2030-01-08', '2030-01-10')])).toBe(true);
  });
});
