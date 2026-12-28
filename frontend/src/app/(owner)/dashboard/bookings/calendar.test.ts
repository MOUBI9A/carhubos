import { describe, expect, it } from 'vitest';
import { addDays, todayIso } from '@/components/booking/availability';
import type { Booking } from './types';
import { keepsCar, listParts, mondayOf, monthGrid, placeBar, shiftMonth } from './calendar';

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
  it('lists the work first: cars that are out, today and later, then the days before', () => {
    const row = (id: string, status: string, start: string, end: string) => ({ ...b(start, end), id, status }) as unknown as Booking;
    const rows = [row('old', 'COMPLETED', '2026-12-02', '2026-12-05'), row('newer', 'COMPLETED', '2026-12-20', '2026-12-22'), row('soon', 'APPROVED', '2026-12-28', '2026-12-30'), row('today', 'APPROVED', '2026-12-26', '2026-12-30'), row('out', 'ACTIVE', '2026-12-10', '2026-12-29'), row('late', 'OVERDUE', '2026-12-18', '2026-12-24')];
    const { now, days, past } = listParts(rows, '2026-12-26');
    expect(now.map((x) => x.id)).toEqual(['late', 'out']);
    expect(days.map(([day]) => day)).toEqual(['2026-12-26', '2026-12-28']);
    expect(past.map(([day]) => day)).toEqual(['2026-12-20', '2026-12-02']);
    expect(listParts(rows, '').days).toHaveLength(6);
  });
});
