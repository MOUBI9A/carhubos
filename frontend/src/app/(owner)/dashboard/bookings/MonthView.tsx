"use client";

import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { todayIso } from '@/components/booking/availability';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import { BookingRow } from './BookingRow';
import { firstDay, keepsCar, lastDay } from './calendar';
import type { Booking } from './types';

/** A normal month calendar: what leaves and what comes back each day. Pick a day to see it below. */
export function MonthView({
  month,
  days,
  bookings,
  carCount,
  onOpen,
  onCreate,
}: {
  month: string;
  days: string[];
  bookings: Booking[];
  carCount: number;
  onOpen: (b: Booking) => void;
  onCreate: (day: string) => void;
}) {
  const tx = useTx();
  const dates = useDates();
  const today = todayIso();
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked && days.includes(picked) ? picked : days.includes(today) ? today : `${month.slice(0, 7)}-01`;

  const byDay = useMemo(() => {
    const live = bookings.filter((b) => b.status !== 'CANCELLED');
    return new Map(
      days.map((day) => [
        day,
        {
          leaves: live.filter((b) => firstDay(b) === day),
          back: live.filter((b) => lastDay(b) === day && firstDay(b) !== day),
          out: new Set(live.filter((b) => keepsCar(b, day)).map((b) => b.carId)).size,
        },
      ]),
    );
  }, [bookings, days]);

  const chosen = byDay.get(selected);
  const still = bookings.filter((b) => b.status !== 'CANCELLED' && keepsCar(b, selected) && firstDay(b) !== selected);

  const block = (title: string, rows: Booking[]) =>
    rows.length > 0 && (
      <div>
        <h3 className="border-b border-hairline bg-surface-raised px-4 py-2 text-sm font-medium text-text-muted">
          {title} ({rows.length})
        </h3>
        <div className="divide-y divide-hairline">
          {rows.map((b) => (
            <BookingRow key={b.id} booking={b} onOpen={onOpen} />
          ))}
        </div>
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft">
        <div className="grid grid-cols-7 border-b border-hairline">
          {days.slice(0, 7).map((d) => (
            <div key={d} className="py-2.5 text-center text-xs font-medium text-text-muted sm:text-sm">
              {dates.weekday(d)}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day, i) => {
            const info = byDay.get(day)!;
            const outside = day.slice(0, 7) !== month.slice(0, 7);
            const items = [
              ...info.leaves.map((b) => ({ b, leaves: true })),
              ...info.back.map((b) => ({ b, leaves: false })),
            ];
            return (
              <button
                key={day}
                type="button"
                onClick={() => setPicked(day)}
                aria-pressed={day === selected}
                aria-label={`${dates.long(day)}: ${info.leaves.length} ${tx('leave')}, ${info.back.length} ${tx('come back')}, ${info.out} ${tx('cars with clients')}`}
                className={cn(
                  'flex min-h-20 flex-col gap-1 border-hairline p-1.5 text-start transition-colors hover:bg-surface-raised sm:min-h-32 sm:p-2',
                  (i + 1) % 7 !== 0 && 'border-e',
                  i < days.length - 7 && 'border-b',
                  outside && 'bg-foreground/[0.02]',
                  day === selected && 'bg-primary/[0.07] ring-2 ring-inset ring-primary',
                )}
              >
                <span className="flex items-center justify-between">
                  <span
                    className={cn(
                      'flex h-7 min-w-7 items-center justify-center rounded-full text-sm font-semibold',
                      day === today ? 'bg-primary text-primary-foreground' : outside ? 'text-text-faint' : 'text-foreground',
                    )}
                  >
                    {dates.dayNumber(day)}
                  </span>
                  {info.out > 0 && (
                    <span className="hidden text-xs text-text-faint sm:inline" title={tx('cars with clients')}>
                      {info.out}/{carCount}
                    </span>
                  )}
                </span>
                {/* Phones: two small counters. Bigger screens: names. */}
                <span className="flex flex-wrap gap-x-2 text-xs font-medium sm:hidden">
                  {info.leaves.length > 0 && (
                    <span className="flex items-center text-info">
                      <ArrowUpRight className="h-3 w-3" />
                      {info.leaves.length}
                    </span>
                  )}
                  {info.back.length > 0 && (
                    <span className="flex items-center text-success">
                      <ArrowDownLeft className="h-3 w-3" />
                      {info.back.length}
                    </span>
                  )}
                </span>
                <span className="hidden min-w-0 flex-col gap-1 sm:flex">
                  {items.slice(0, 3).map(({ b, leaves }) => (
                    <span
                      key={`${b.id}-${leaves}`}
                      className={cn(
                        'flex items-center gap-1 overflow-hidden rounded px-1.5 py-0.5 text-xs text-foreground',
                        leaves ? 'bg-info/15' : 'bg-success/15',
                      )}
                    >
                      {leaves ? <ArrowUpRight className="h-3 w-3 shrink-0 text-info" /> : <ArrowDownLeft className="h-3 w-3 shrink-0 text-success" />}
                      <span dir="auto" className="truncate">{b.car.model}</span>
                    </span>
                  ))}
                  {items.length > 3 && (
                    <span className="px-1 text-xs text-text-muted">
                      +{items.length - 3} {tx('more')}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-hairline px-4 py-3 text-sm text-text-muted">
          <span className="flex items-center gap-1.5">
            <ArrowUpRight className="h-4 w-4 text-info" /> {tx('The car leaves')}
          </span>
          <span className="flex items-center gap-1.5">
            <ArrowDownLeft className="h-4 w-4 text-success" /> {tx('The car comes back')}
          </span>
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft">
        <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground first-letter:uppercase">{dates.long(selected)}</h2>
            <p className="text-sm text-text-muted">
              {chosen?.out ?? 0} {tx('of')} {carCount} {tx('cars with clients')}
            </p>
          </div>
          {selected >= today && (
            <Button variant="outline" onClick={() => onCreate(selected)}>
              <Plus className="h-4 w-4" />
              {tx('Book this day')}
            </Button>
          )}
        </header>
        {block(tx('Cars that leave'), chosen?.leaves ?? [])}
        {block(tx('Cars that come back'), chosen?.back ?? [])}
        {block(tx('Still with clients'), still)}
        {!chosen?.leaves.length && !chosen?.back.length && !still.length && (
          <p className="border-t border-hairline px-4 py-8 text-center text-sm text-text-muted">{tx('Nothing on this day')}</p>
        )}
      </section>
    </div>
  );
}
