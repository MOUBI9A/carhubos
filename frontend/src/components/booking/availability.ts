/** Plain calendar days ("2026-12-24"): no clock times, so no time-zone surprises. */
const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Today at the agency, in Morocco: also right when somebody opens CarHub from another country. */
export const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date());
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const bookingDays = (start: string, end: string) =>
  Math.max(1, Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / DAY));

const RESERVES = new Set(['REQUESTED', 'APPROVED', 'ACTIVE', 'OVERDUE']);

/**
 * Is the car free from `start` until it comes back on `end`? A car that comes back on a
 * day can leave again the same day. A car that is late keeps being busy until it is back.
 */
export function isCarFree(
  carId: string,
  start: string,
  end: string,
  bookings: Array<{ carId: string; status: string; startDate: string; endDate: string }>,
): boolean {
  return !bookings.some(
    (b) =>
      b.carId === carId &&
      RESERVES.has(b.status) &&
      b.startDate.slice(0, 10) < end &&
      (b.endDate.slice(0, 10) > start || (b.status === 'OVERDUE' && start <= todayIso())),
  );
}
