"use client";

import { useMemo } from 'react';
import { useLocale } from 'next-intl';
import { isLocale, localeToBcp47 } from '@/i18n/config';

/** Dates in the reader's language. `day` is a calendar day such as "2026-12-24". */
export function useDates() {
  const locale = useLocale();
  return useMemo(() => {
    const tag = isLocale(locale) ? localeToBcp47[locale] : 'fr-MA';
    const make = (options: Intl.DateTimeFormatOptions) => {
      const format = new Intl.DateTimeFormat(tag, { ...options, timeZone: 'UTC' });
      return (day: string) => format.format(new Date(`${day.slice(0, 10)}T12:00:00Z`));
    };
    return {
      weekday: make({ weekday: 'short' }),
      dayNumber: (day: string) => String(Number(day.slice(8, 10))),
      short: make({ day: 'numeric', month: 'short' }),
      medium: make({ weekday: 'short', day: 'numeric', month: 'short' }),
      long: make({ weekday: 'long', day: 'numeric', month: 'long' }),
      full: make({ day: 'numeric', month: 'short', year: 'numeric' }),
      month: make({ month: 'long', year: 'numeric' }),
      monthShort: make({ month: 'short' }),
      /** "04-23": a birthday, without the year. */
      dayMonth: (md: string) => make({ day: 'numeric', month: 'long' })(`2028-${md}`),
      /** "20–24 déc. 2026", "28 déc. 2026 – 3 janv. 2027": the month and the year only once. */
      range: (from: string, to: string) => {
        const at = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00Z`);
        return new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).formatRange(at(from), at(to));
      },
    };
  }, [locale]);
}

/** The server writes "2026-12-24" in its messages; the reader gets "24 déc.". */
export const niceDays = (text: string, show: (day: string) => string) => text.replace(/\d{4}-\d\d-\d\d/g, show).replace(/ → /g, ' – ');
