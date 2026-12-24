const DAY_MS = 86_400_000;
const dayStart = (date: Date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/**
 * Bookings that need the car on the same days. Rentals are planned per day, so a car
 * that comes back on the 26th can leave again on the 26th; that is not an overlap.
 */
export function sameDaysWhere(start: Date, end: Date) {
  return {
    startDate: { lt: dayStart(end) },
    endDate: { gte: new Date(dayStart(start).getTime() + DAY_MS) },
  };
}
