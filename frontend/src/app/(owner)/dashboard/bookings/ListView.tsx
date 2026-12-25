"use client";

import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import { fill } from '@/lib/site';
import { BookingRow } from './BookingRow';
import { firstDay, listParts } from './calendar';
import type { Booking } from './types';

/**
 * The bookings of a month, one under the other. This month starts with what matters now:
 * the cars that are out, then today and the next days. The days before wait behind a button.
 */
export function ListView({ bookings, today, whole, onOpen }: { bookings: Booking[]; today: string; whole: boolean; onOpen: (b: Booking) => void }) {
  const tx = useTx();
  const dates = useDates();
  const [before, setBefore] = useState(false);
  const { now, days, past } = useMemo(() => listParts(bookings, whole ? '' : today), [bookings, whole, today]);

  const group = (title: React.ReactNode, rows: Booking[], strong: boolean, key: string) => (
    <section key={key}>
      <h2 className={cn('mb-2 text-sm font-semibold first-letter:uppercase', strong ? 'text-primary' : 'text-text-muted')}>{title}</h2>
      <div className="divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft">
        {rows.map((b) => <BookingRow key={b.id} booking={b} onOpen={onOpen} />)}
      </div>
    </section>
  );
  const byDay = (list: [string, Booking[]][]) => list.map(([day, rows]) => group(<>{day === today ? `${tx('Today')}, ` : ''}{dates.long(day)}</>, rows, day === today, day));
  const hidden = past.reduce((n, [, rows]) => n + rows.length, 0);

  return (
    <div className="space-y-5">
      {now.length > 0 && group(tx('Cars with clients now'), now, true, 'now')}
      {byDay(days)}
      {hidden > 0 && (
        <button type="button" aria-expanded={before} onClick={() => setBefore((v) => !v)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-hairline bg-surface px-4 text-sm font-semibold text-foreground hover:border-primary/50">
          {fill(tx('The days before ({n})'), { n: String(hidden) })}
          <ChevronDown className={cn('h-4 w-4 transition-transform', before && 'rotate-180')} />
        </button>
      )}
      {before && byDay(past)}
    </div>
  );
}
