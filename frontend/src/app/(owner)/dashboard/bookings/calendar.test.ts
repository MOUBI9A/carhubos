import { describe, expect, it } from 'vitest';
import { addDays, todayIso } from '@/components/booking/availability';
import { keepsCar, mondayOf, monthGrid, placeBar, shiftMonth } from './calendar';

const b = (startDate: string, endDate: string) => ({ startDate: `${startDate}T00:00:00Z`, endDate: `${endDate}T00:00:00Z` });

describe('booking calendar', () => {
  it('shows whole weeks from Monday to Sunday', () => {
    expect(mondayOf('2026-12-24')).toBe('2026-12-21');
    const grid = monthGrid('2026-12-24');
    expect(grid[0]).toBe('2026-11-30');
    expect(grid[grid.length - 1]).toBe('2027-01-03');
    expect(grid.length % 7).toBe(0);
    expect(monthGrid('2027-02-10')).toHaveLength(28);
  });
  it('moves over the new year', () => {
    expect(shiftMonth('2026-12-24', 1)).toBe('2027-01-01');
    expect(shiftMonth('2027-01-15', -1)).toBe('2026-12-01');
  });
  it('places bars and marks the ones that go over the edge', () => {
    expect(placeBar(b('2026-12-24', '2026-12-27'), '2026-12-24', 7)).toEqual({ start: 0, span: 3, cutStart: false, cutEnd: false });
    expect(placeBar(b('2026-12-20', '2027-01-20'), '2026-12-24', 7)).toEqual({ start: 0, span: 7, cutStart: true, cutEnd: true });
    expect(placeBar(b('2026-12-20', '2026-12-24'), '2026-12-24', 7)).toBeNull();
  });
  it('frees the car on the day it comes back', () => {
    const r = b('2026-12-24', '2026-12-26');
    expect(['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map((d) => keepsCar(r, d))).toEqual([false, true, true, false]);
  });
});

describe('a car that is out', () => {
  const today = todayIso();
  const rental = (status: 'ACTIVE' | 'OVERDUE' | 'APPROVED', back: string) => ({
    startDate: `${addDays(today, -4)}T10:00:00.000Z`,
    endDate: `${back}T10:00:00.000Z`,
    status,
  });

  it('stays in the calendar today, on its last day and when it is late', () => {
    expect(placeBar(rental('ACTIVE', today), today, 14)).toMatchObject({ start: 0, span: 1 });
    expect(placeBar(rental('OVERDUE', addDays(today, -1)), today, 14)).toMatchObject({ start: 0, span: 1 });
    expect(placeBar(rental('APPROVED', today), today, 14)).toBeNull();
  });
});
