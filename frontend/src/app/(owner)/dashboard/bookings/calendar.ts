import { addDays, isoDay, todayIso } from '@/components/booking/availability';
import type { Booking } from './types';

export type CalendarView = 'cars' | 'month' | 'list';

/** Monday of the week that holds `day`. */
export function mondayOf(day: string): string {
  const weekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

/** The weeks shown for a month: whole weeks, Monday to Sunday. */
export function monthGrid(day: string): string[] {
  const first = `${day.slice(0, 7)}-01`;
  const start = mondayOf(first);
  const last = addDays(shiftMonth(first, 1), -1);
  const weeks = Math.ceil((Date.parse(last) - Date.parse(start)) / 86_400_000 / 7 + 0.01);
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
}

export function shiftMonth(day: string, months: number): string {
  const [y, m] = day.split('-').map(Number);
  return isoDay(new Date(y, m - 1 + months, 1));
}

export const firstDay = (b: Pick<Booking, 'startDate'>) => b.startDate.slice(0, 10);
export const lastDay = (b: Pick<Booking, 'endDate'>) => b.endDate.slice(0, 10);

type Rental = Pick<Booking, 'startDate' | 'endDate'> & { status?: Booking['status'] };

/** The day the car is free again. A car that is out stays out today, until someone presses "The car is back". */
function freeFrom(b: Rental): string {
  const planned = lastDay(b);
  const tomorrow = addDays(todayIso(), 1);
  const out = b.status === 'OVERDUE' || b.status === 'ACTIVE';
  return out && planned < tomorrow ? tomorrow : planned;
}

/** Does this booking keep the car on `day`? The day it comes back does not count. */
export function keepsCar(b: Rental, day: string): boolean {
  const from = firstDay(b);
  const back = freeFrom(b);
  return from <= day && (day < back || from === back);
}

/** Where a bar starts and how long it is, in days, inside the shown window. */
export function placeBar(b: Rental, first: string, count: number) {
  const diff = (d: string) => Math.round((Date.parse(d) - Date.parse(first)) / 86_400_000);
  const from = diff(firstDay(b));
  const until = Math.max(diff(freeFrom(b)), from + 1);
  const start = Math.max(from, 0);
  const end = Math.min(until, count);
  if (end <= start) return null;
  return { start, span: end - start, cutStart: from < 0, cutEnd: until > count };
}

/**
 * The list of a month in the order of the work: the cars that are out (the first to come back first),
 * then today and the next days, then the days before, the newest first. Without `today` it is only a month.
 */
export function listParts(bookings: Booking[], today: string): { now: Booking[]; days: [string, Booking[]][]; past: [string, Booking[]][] } {
  const out = (b: Booking) => !!today && (b.status === 'ACTIVE' || b.status === 'OVERDUE');
  const groups = new Map<string, Booking[]>();
  [...bookings]
    .filter((b) => !out(b))
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .forEach((b) => groups.set(firstDay(b), [...(groups.get(firstDay(b)) ?? []), b]));
  const all = [...groups.entries()];
  return {
    now: bookings.filter(out).sort((a, b) => a.endDate.localeCompare(b.endDate)),
    days: all.filter(([day]) => day >= today),
    past: today ? all.filter(([day]) => day < today).reverse() : [],
  };
}
