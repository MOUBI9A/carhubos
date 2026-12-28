"use client";

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { addDays, isBusy, todayInMorocco } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { cn } from '@/lib/utils';

const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
const shiftMonth = (first: string, n: number) => {
  const d = new Date(`${first}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

/** "lun", "Mon". In Arabic two days start the same way, so the whole word without its article is shown. */
const shortDay = (word: string) => (/[\u0600-\u06FF]/.test(word) ? word.replace(/^ال/, '') : word.slice(0, 3));

/** One month. Press the day the car leaves, then the day it comes back. Taken days cannot be pressed. */
export function DayPicker({
  from,
  to,
  busy,
  onChange,
}: {
  from: string;
  to: string;
  busy: { from: string; to: string }[];
  onChange: (from: string, to: string) => void;
}) {
  const tx = useTx();
  const dates = useDates();
  const today = todayInMorocco();
  const [month, setMonth] = useState(monthOf(from));
  /** The first press is done, we wait for the second one. */
  const [start, setStart] = useState<string | null>(null);

  const cells = useMemo(() => {
    const weekday = (new Date(`${month}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday first
    const count = new Date(Date.parse(`${shiftMonth(month, 1)}T00:00:00Z`) - 86_400_000).getUTCDate();
    return [...Array<null>(weekday).fill(null), ...Array.from({ length: count }, (_, i) => addDays(month, i))];
  }, [month]);

  const taken = (day: string) => isBusy(busy, day, addDays(day, 1));
  const possible = (day: string) => {
    if (day < today || day > addDays(today, 365)) return false;
    if (start && day > start) return !isBusy(busy, start, day) && day <= addDays(start, 90);
    return !taken(day);
  };
  const press = (day: string) => {
    if (start && day > start) {
      onChange(start, day);
      setStart(null);
    } else setStart(day);
  };
  const inside = (day: string) => (start ? day === start : day >= from && day <= to);
  const edge = (day: string) => (start ? day === start : day === from || day === to);

  return (
    <div>
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label={tx('Month before')}
          disabled={month <= monthOf(today)}
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
          className="grid h-11 w-11 place-items-center rounded-lg hover:bg-surface-raised disabled:opacity-30"
        >
          <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
        </button>
        <p className="font-semibold first-letter:uppercase">{dates.month(month)}</p>
        <button
          type="button"
          aria-label={tx('Next month')}
          disabled={month >= monthOf(addDays(today, 330))}
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
          className="grid h-11 w-11 place-items-center rounded-lg hover:bg-surface-raised disabled:opacity-30"
        >
          <ChevronRight className="h-5 w-5 rtl:rotate-180" />
        </button>
      </div>
      <div className="mt-1 grid grid-cols-7 text-center text-sm">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="py-1.5 text-xs text-text-muted" aria-hidden>
            {shortDay(dates.weekday(addDays('2024-01-01', i)))}
          </span>
        ))}
        {cells.map((day, i) =>
          day ? (
            <button
              key={day}
              type="button"
              disabled={!possible(day)}
              aria-pressed={edge(day)}
              aria-label={`${dates.long(day)}${taken(day) ? `, ${tx('taken')}` : ''}`}
              onClick={() => press(day)}
              className={cn(
                'relative h-11 rounded-lg font-medium tabular outline-none focus-visible:ring-2 focus-visible:ring-primary',
                inside(day) && 'bg-primary/12',
                edge(day) && 'bg-primary text-primary-foreground',
                !inside(day) && 'enabled:hover:bg-surface-raised',
                'disabled:text-text-muted/50',
                taken(day) && day >= today && 'disabled:line-through',
              )}
            >
              {Number(day.slice(8))}
            </button>
          ) : (
            <span key={`x${i}`} />
          ),
        )}
      </div>
      <p className="mt-3 text-sm text-text-muted" aria-live="polite">
        {start ? tx('Now press the day the car comes back.') : tx('Press the day the car leaves. Crossed days are taken.')}
      </p>
    </div>
  );
}
