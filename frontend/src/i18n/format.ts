"use client";

import { useMemo } from 'react';
import { createFormatter, useLocale, useTimeZone, type Locale } from 'next-intl';

/**
 * Numbers and dates in the language of the reader, the same on every phone.
 * Arabic: Moroccan months (دجنبر) and the digits people use in Morocco (0-9), also on
 * older phones that would write ٠-٩ by themselves.
 */
export function useFormatter() {
  const locale = useLocale();
  const timeZone = useTimeZone() ?? 'Africa/Casablanca';
  return useMemo(() => {
    const words = createFormatter({ locale: (locale === 'ar' ? 'ar-MA-u-nu-latn' : locale) as Locale, timeZone });
    const digits = createFormatter({ locale: (locale === 'ar' ? 'ar-u-nu-latn' : locale) as Locale, timeZone });
    return { ...words, number: digits.number };
  }, [locale, timeZone]);
}
