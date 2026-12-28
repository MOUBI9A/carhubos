/** Calendar days as the agency sees them (Morocco time by default), not as the server's clock does. */
export const AGENCY_TIMEZONE = 'Africa/Casablanca';

const DAY_MS = 86_400_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

/** "2026-12-24" for the moment `date`, in the agency's time zone. */
export function dayKey(date: Date, timeZone = AGENCY_TIMEZONE): string {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatters.set(timeZone, format);
  }
  return format.format(date);
}

/** Moves a day key by a number of days: shiftDay('2026-12-31', 1) → '2027-01-01'. */
export function shiftDay(key: string, days: number): string {
  return new Date(Date.parse(`${key}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** `count` day keys in a row, starting at `first`. */
export function dayRange(first: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => shiftDay(first, i));
}

/** The last 12 months, oldest first: [{ key: '2026-01', month: 'JAN' }, …]. */
export function lastTwelveMonths(today: string): Array<{ key: string; month: string }> {
  const names = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const [year, month] = today.split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const at = year * 12 + (month - 1) - 11 + i;
    const m = at % 12;
    return { key: `${Math.floor(at / 12)}-${String(m + 1).padStart(2, '0')}`, month: names[m] };
  });
}

/**
 * How many different cars are with clients on each day. A rental counts from its first
 * day until the day before the car comes back (at least one day), like the calendar does.
 */
export function carsOutPerDay(
  days: string[],
  rentals: Array<{ carId: string; startDate: Date; endDate: Date }>,
  timeZone = AGENCY_TIMEZONE,
): number[] {
  const spans = rentals.map((r) => {
    const from = dayKey(r.startDate, timeZone);
    const back = dayKey(r.endDate, timeZone);
    return { carId: r.carId, from, until: back > from ? shiftDay(back, -1) : from };
  });
  return days.map((day) => new Set(spans.filter((s) => s.from <= day && day <= s.until).map((s) => s.carId)).size);
}
