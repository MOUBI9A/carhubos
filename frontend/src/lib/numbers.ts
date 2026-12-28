/** 12345 → "12 345", "12,345": the way of the language on the screen, not of the phone. */
export function count(n: number | null | undefined, options?: Intl.NumberFormatOptions): string {
  const lang = typeof document === 'undefined' ? 'fr' : document.documentElement.lang || 'fr';
  return new Intl.NumberFormat(lang.startsWith('ar') ? 'ar-u-nu-latn' : lang, options).format(Number(n ?? 0));
}

/** "25 déc. 2026", in the language on the screen. */
export function fullDay(iso: string): string {
  const lang = typeof document === 'undefined' ? 'fr' : document.documentElement.lang || 'fr';
  return new Intl.DateTimeFormat(lang.startsWith('ar') ? 'ar-MA-u-nu-latn' : lang === 'en' ? 'en-GB' : lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
}
