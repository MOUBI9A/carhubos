import type { Tx } from '@/i18n/tx';

/** What the server said when a booking was refused, in plain words. */
export function bookingErrorText(message: unknown, tx: Tx): string {
  const text = Array.isArray(message) ? message.join(' ') : String(message ?? '');
  if (/right now/i.test(text)) return tx('A colleague is booking this car right now. Choose another car, or wait.');
  if (/already booked for these dates\.$/i.test(text)) return tx('Someone just booked this car on these days. Choose another car.');
  if (/already booked/i.test(text)) return tx('This car is already booked on these days. The client is now on the waiting list.');
  if (/Vehicle Hard-Locked/i.test(text)) return tx('A paper of this car has expired. Renew it first.');
  if (/book a blocked client/i.test(text)) return tx('Only the owner or a manager can book this client. Ask them.');
  if (/Renter Hard-Locked/i.test(text)) return tx('This client is on the blacklist. A reason is needed to continue.');
  if (/plan|quota|limit/i.test(text)) return tx('Your plan has reached its limit of bookings for this month.');
  return tx('Check the details and try again.');
}
