"use client";

import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Check } from 'lucide-react';
import { todayIso } from '@/components/booking/availability';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { BookingRow } from './BookingRow';
import { firstDay, lastDay } from './calendar';
import type { Booking, BookingStatus } from './types';

export type Todo = 'accept' | 'out' | 'back' | 'late' | 'deposit';

/** The squares of the first page open the bookings they count, whatever the month. */
const TODO: Record<Todo, { title: string; status: BookingStatus; deposit?: Booking['depositStatus']; keep: (b: Booking, today: string) => boolean }> = {
  accept: { title: 'Bookings to accept', status: 'REQUESTED', keep: () => true },
  out: { title: 'Cars leave today', status: 'APPROVED', keep: (b, today) => firstDay(b) <= today },
  back: { title: 'Cars come back today', status: 'ACTIVE', keep: (b, today) => lastDay(b) === today },
  late: { title: 'Cars are late', status: 'OVERDUE', keep: () => true },
  deposit: { title: 'Deposits to give back', status: 'COMPLETED', deposit: 'HELD', keep: (b) => b.depositStatus === 'HELD' },
};
export const isTodo = (value: string | null): value is Todo => !!value && value in TODO;

export function TodoList({ todo, round, onOpen, onAll }: { todo: Todo; round: number; onOpen: (b: Booking) => void; onAll: () => void }) {
  const tx = useTx();
  const [rows, setRows] = useState<Booking[] | null>(null);
  const { title, status, deposit, keep } = TODO[todo];
  const load = useCallback(() => {
    api
      .get<Booking[]>('/bookings', { params: { status, depositStatus: deposit } })
      .then(({ data }) => setRows(data.filter((b) => keep(b, todayIso())).sort((a, b) => a.startDate.localeCompare(b.startDate))))
      .catch(() => setRows((now) => now ?? []));
  }, [status, deposit, keep]);
  // `round` grows when a booking changed.
  useEffect(load, [load, round]);

  return (
    <section aria-label={tx(title)} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          {tx(title)} {rows && <span className="font-normal text-text-muted">{rows.length}</span>}
        </h2>
        <Button variant="outline" onClick={onAll}><CalendarDays className="h-4 w-4" />{tx('All the bookings')}</Button>
      </div>
      {!rows ? (
        <Card padding="none" className="space-y-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}</Card>
      ) : rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/15 text-success"><Check className="h-6 w-6" /></span>
          <p className="text-base font-semibold text-foreground">{tx('Nothing waits here. Well done.')}</p>
        </Card>
      ) : (
        <div className="divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft">
          {rows.map((b) => <BookingRow key={b.id} booking={b} onOpen={onOpen} />)}
        </div>
      )}
    </section>
  );
}
