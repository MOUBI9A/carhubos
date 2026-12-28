/**
 * The name of a kind of page, for counting. A number of a car, a client or a booking is cut out,
 * and so is everything that could say who the reader is. Only pages we know are counted.
 */
const KNOWN = /^\/(landing|login|signup|demo|verify-email|onboarding|forgot-password|reset-password|privacy|terms|support|cars|agency|dashboard|agent|portal|admin)(\/|$)/;

export function placeOf(path: string): string | null {
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (clean.length > 200 || !KNOWN.test(clean)) return null;
  const parts = clean.split('/').slice(1);
  // The website of an agency: every agency is the same place.
  if (parts[0] === 'agency') return parts.length > 2 ? '/agency/car' : '/agency';
  if (parts[0] === 'cars') return parts.length > 1 ? '/cars/car' : '/cars';
  const named = parts.map((part) => (/^[a-z][a-z-]{1,30}$/.test(part) ? part : '…'));
  return `/${named.slice(0, 4).join('/')}`;
}
