"use client";

import { useMemo } from 'react';
import { useLocale } from 'next-intl';
import { isLocale, localeToBcp47 } from '@/i18n/config';
import { cn } from '@/lib/utils';

const input = 'h-12 w-full rounded-xl border border-hairline bg-surface px-4 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

/** "07-01": a day and a month, without a year. */
export function DayOfYear({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const locale = useLocale();
  const months = useMemo(() => {
    const f = new Intl.DateTimeFormat(isLocale(locale) ? localeToBcp47[locale] : 'fr-MA', { month: 'long', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => f.format(new Date(Date.UTC(2026, i, 15))));
  }, [locale]);
  const [month, day] = value.split('-');
  const last = new Date(Date.UTC(2028, Number(month), 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <div>
      <p className="mb-1.5 text-sm text-text-muted">{label}</p>
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2">
        <select aria-label={label} value={day} onChange={(e) => onChange(`${month}-${e.target.value}`)} className={cn(input, 'px-3')}>
          {Array.from({ length: last }, (_, i) => <option key={i} value={pad(i + 1)}>{i + 1}</option>)}
        </select>
        <select aria-label={label} value={month} onChange={(e) => onChange(`${e.target.value}-${pad(Math.min(Number(day), new Date(Date.UTC(2028, Number(e.target.value), 0)).getUTCDate()))}`)} className={cn(input, 'px-3 first-letter:uppercase')}>
          {months.map((m, i) => <option key={m} value={pad(i + 1)}>{m}</option>)}
        </select>
      </div>
    </div>
  );
}
