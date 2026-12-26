import 'server-only';
import { createHash } from 'crypto';
import { locales } from './config';
import { allTexts, translate } from './dictionary';
import { shelf, type Texts } from './store';

/** English needs only the few texts that are not said as they are written in the code. */
function textsOf(locale: string): Texts {
  const texts: Texts = {};
  for (const key of allTexts()) {
    const said = translate(key, locale);
    if (locale !== 'en' || said !== key) texts[key] = said;
  }
  return texts;
}

let version = '';
/**
 * Puts every language in the memory of the server, where the pages are first drawn.
 * Returns a short mark that changes when a text changes: the address of the files for the browser.
 */
export function fillTexts(): string {
  if (version) return version;
  const all = shelf();
  const hash = createHash('sha1');
  for (const locale of locales) hash.update(JSON.stringify((all[locale] = textsOf(locale))));
  return (version = hash.digest('hex').slice(0, 12));
}

/** The address of the file with the short texts of one language. */
export const textsFile = (locale: string) => `/dict/${locale}.js?v=${fillTexts()}`;
