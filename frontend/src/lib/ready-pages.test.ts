import { describe, expect, it } from 'vitest';
import { copyAddress, hasReadyCopy, isPageOpening, withoutMarks } from './ready-pages';

describe('pages with a ready copy', () => {
  it.each(['/landing', '/login', '/terms', '/cars', '/cars/3f2b', '/agency/atlas-rent', '/agency/atlas-rent/3f2b'])('%s has one', (path) => expect(hasReadyCopy(path)).toBe(true));
  // Pages with a private key in the address, or with somebody's own things.
  it.each(['/', '/dashboard', '/portal', '/admin', '/sign/abc', '/review/abc', '/reset-password', '/verify-email', '/estimate-approval/abc', '/agency', '/cars/a/b', '/landing/x'])('%s has none', (path) =>
    expect(hasReadyCopy(path)).toBe(false),
  );

  it('keeps one copy for each language and each question, not one for each click on Facebook', () => {
    const at = (search: string, locale: string) => copyAddress(new URL(`https://www.carhub.codes/cars${search}`), locale).href;
    expect(at('?fbclid=123&utm_source=x', 'fr')).toBe('https://www.carhub.codes/cars?hl=fr');
    expect(at('?type=SUV&city=Rabat&gclid=1', 'ar')).toBe(at('?city=Rabat&type=SUV', 'ar'));
    expect(at('', 'fr')).not.toBe(at('', 'ar'));
    // Nobody can put another language in the copy of a language.
    expect(at('?hl=ar', 'fr')).toBe('https://www.carhub.codes/cars?hl=fr');
  });

  it('removes the marks of other websites and nothing else', () => {
    const clean = (search: string) => withoutMarks(new URL(`https://atlas.carhub.codes/${search}`))?.href ?? null;
    expect(clean('?fbclid=1&utm_source=ig&from=2026-12-27')).toBe('https://atlas.carhub.codes/?from=2026-12-27');
    expect([clean(''), clean('?from=2026-12-27')]).toEqual([null, null]);
  });

  it('is for people who open a page', () => {
    expect([isPageOpening('text/html,application/xhtml+xml'), isPageOpening('*/*'), isPageOpening(null)]).toEqual([true, false, false]);
  });
});
