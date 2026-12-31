/**
 * The short texts, one language at a time.
 * The server keeps every language in memory (dict-server.ts). The browser gets only the language of the
 * reader, as a small file it keeps for a year (app/dict), so a French reader does not download the Arabic
 * and the English words on every first visit.
 */
export type Texts = Record<string, string>;
export type Tx = (text: string) => string;

type Shelf = Record<string, Texts | undefined>;
const home = globalThis as { __CARHUB_TEXTS?: Shelf; __CARHUB_TEXTS_V?: string };

export const shelf = (): Shelf => (home.__CARHUB_TEXTS ??= {});

/** `text` in the language `locale`. A text nobody translated stays as it is written in the code. */
export function say(text: string, locale: string): string {
  return shelf()[locale]?.[text] ?? text;
}

const outputs = new WeakMap<Texts, Set<string>>();
/** True when `text` is one of our own sentences, in a language that is loaded (not a raw server message). */
export function isOurText(text: string): boolean {
  for (const texts of Object.values(shelf())) {
    if (!texts) continue;
    if (text in texts) return true;
    let said = outputs.get(texts);
    if (!said) outputs.set(texts, (said = new Set(Object.values(texts))));
    if (said.has(text)) return true;
  }
  return false;
}

const coming: Record<string, Promise<void> | undefined> = {};
/**
 * Brings one more language to the browser: for a message written for somebody else (a client who wrote
 * in Arabic, a picture for Instagram in French), or just before the reader changes language.
 */
export function loadTexts(locale: string, version = home.__CARHUB_TEXTS_V ?? ''): Promise<void> {
  if (shelf()[locale] || typeof document === 'undefined') return Promise.resolve();
  return (coming[locale] ??= new Promise<void>((done) => {
    const script = document.createElement('script');
    script.src = `/dict/${locale}.js?v=${version}`;
    script.onload = script.onerror = () => done();
    document.head.appendChild(script);
  }));
}
