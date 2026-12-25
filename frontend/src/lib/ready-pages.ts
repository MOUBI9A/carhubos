/**
 * Pages that are the same for everybody who reads the same language: nothing on them comes from
 * the session. The hosting (Vercel CDN) keeps a ready copy close to the visitor, so they open at
 * once even when nobody came for an hour and the server sleeps.
 *
 * - The front door (middleware.ts) puts the language in the address the copy is kept under, and sends
 *   links with the marks of Facebook, Instagram or Google (?fbclid=…) to the clean address: one
 *   copy for everybody instead of one for each click.
 * - next.config.ts gives these pages the header that allows the copy.
 * - Pages with cars and prices show the copy, then ask for the newest answer (components/Fresh.tsx).
 */
export const LANGUAGE_KEY = 'hl';

/** Words and pictures only; they change when a new version goes online, and that empties the copies. */
export const STILL_PAGES = ['/landing', '/login', '/signup', '/forgot-password', '/privacy', '/terms', '/support', '/account-deletion'];
export const STILL_FOR = 'max-age=86400, stale-while-revalidate=604800';

/** Cars, prices and free days. */
export const LIVE_PAGES = ['/cars', '/cars/:car', '/agency/:slug', '/agency/:slug/:car'];
export const LIVE_FOR = 'max-age=60, stale-while-revalidate=259200';

/** The questions these pages understand; the rest of the address does not change what they show. */
const KNOWN = new Set(['city', 'from', 'to', 'type', 'gearbox', 'fuel', 'maxPrice', 'sort', 'page']);

/** What other websites add to a link when somebody presses it. */
const MARKS = /^(utm_\w+|fbclid|gclid|gbraid|wbraid|msclkid|ttclid|igsh|igshid|mibextid|srsltid|_gl)$/;
export function withoutMarks(url: URL): URL | null {
  const marks = [...url.searchParams.keys()].filter((key) => MARKS.test(key));
  if (!marks.length) return null;
  const clean = new URL(url);
  marks.forEach((key) => clean.searchParams.delete(key));
  return clean;
}

/** A person opens a page (not a program, and not the site itself asking for data between two pages). */
export const isPageOpening = (accept: string | null) => !!accept?.includes('text/html');

export function hasReadyCopy(pathname: string): boolean {
  if (STILL_PAGES.includes(pathname)) return true;
  const [first, ...rest] = pathname.split('/').slice(1);
  return (first === 'cars' && rest.length <= 1) || (first === 'agency' && (rest.length === 1 || rest.length === 2));
}

/** The address of the copy: same page, known questions in a fixed order, and the language. */
export function copyAddress(url: URL, locale: string): URL {
  const copy = new URL(url);
  copy.search = '';
  for (const key of [...KNOWN].sort()) {
    const value = url.searchParams.get(key);
    if (value) copy.searchParams.set(key, value);
  }
  copy.searchParams.set(LANGUAGE_KEY, locale);
  return copy;
}
