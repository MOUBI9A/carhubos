"use client";

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, ArrowUpRight, BellRing, Check, Clock, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { NewBookingModal } from '@/components/booking/NewBookingWindow';
import { addDays, todayIso } from '@/components/booking/availability';
import { agendaOf, type Agenda } from '@/components/today/agenda';
import { Heading, link, TodayCard, TodoTile } from '@/components/today/Today';
import type { Booking } from '@/app/(owner)/dashboard/bookings/types';
import { MessagesNotice } from '@/components/MessagesNotice';
import { WaitingNotice } from '@/components/WaitingNotice';
import { WebRequestsNotice } from '@/components/WebRequestsNotice';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { useDates } from '@/lib/useDates';
import { navFor } from '@/lib/nav';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { cn } from '@/lib/utils';

interface Task {
  id: string;
  title: string;
  description?: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
}

interface Day {
  agenda: Agenda;
  requests: number;
  tasks: Task[];
}

const ORDER = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 } as const;

/** The first screen of everyone who works at the counter: what to do now, most urgent first. */
export default function AgentToday() {
  const router = useRouter();
  const { user, viewer, can } = useAuth();
  const { showToast } = useToast();
  const tx = useTx();
  const dates = useDates();
  const [day, setDay] = useState<Day | null>(null);
  const [failed, setFailed] = useState(false);
  const [booking, setBooking] = useState(false);
  const today = todayIso();
  const seesBookings = can('booking.view');

  const load = useCallback(async () => {
    if (!seesBookings) return;
    setFailed(false);
    try {
      const [near, asked, tasks] = await Promise.all([
        api.get<Booking[]>('/bookings', { params: { from: `${today}T00:00:00.000Z`, to: `${addDays(today, 14)}T23:59:59.999Z` } }),
        api.get<Booking[]>('/bookings', { params: { status: 'REQUESTED' } }),
        api.get<Task[]>('/tasks'),
      ]);
      setDay({
        agenda: agendaOf(near.data, today),
        requests: asked.data.length,
        tasks: tasks.data.filter((t) => t.status !== 'COMPLETED').sort((a, b) => ORDER[a.priority] - ORDER[b.priority]),
      });
    } catch {
      setFailed(true);
    }
  }, [seesBookings, today]);

  useEffect(() => {
    void load();
  }, [load]);

  const finish = async (task: Task) => {
    setDay((d) => d && { ...d, tasks: d.tasks.filter((t) => t.id !== task.id) });
    try {
      await api.patch(`/tasks/${task.id}/status`, { status: 'COMPLETED' });
      showToast('success', 'Task done', task.title);
    } catch {
      showToast('danger', 'Not saved', 'Please try again.');
      void load();
    }
  };

  const others = navFor(viewer).flatMap((s) => s.pages).filter((p) => p.href !== '/agent');

  return (
    <div className="space-y-6 pb-10 lg:space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
            {tx('Hello')}{user?.name ? `${tx(',')} ${user.name.split(' ')[0]}` : ''}
          </h1>
          <p className="mt-1 text-sm text-text-muted first-letter:uppercase">{dates.long(today)}</p>
        </div>
        <div className="page-actions max-sm:w-full">
          {can('inspection.perform') && (
            <Link
              href="/dashboard/guardian"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-raised"
            >
              <ShieldCheck className="h-4 w-4" />
              {tx('Check a car')}
            </Link>
          )}
          {can('booking.create') && (
            <Button onClick={() => setBooking(true)}>
              <Plus className="h-4 w-4" />
              {tx('New booking')}
            </Button>
          )}
        </div>
      </header>

      <WebRequestsNotice />
      <MessagesNotice />
      <WaitingNotice />

      {/* People without the booking pages (accounts, workshop) get their own pages as big buttons. */}
      {!seesBookings && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((p) => (
            <Link key={p.href} href={p.href} className="flex items-center gap-4 rounded-2xl border border-hairline bg-surface p-5 text-base font-semibold text-foreground shadow-soft transition-colors hover:border-primary/50">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><p.icon className="h-5 w-5" /></span>
              {tx(p.label)}
            </Link>
          ))}
        </div>
      )}

      {seesBookings && failed && (
        <Card className="flex flex-col items-center gap-4 p-10 text-center">
          <p className="font-medium text-foreground">{tx('Connection problem')}</p>
          <Button variant="outline" onClick={load}><RefreshCw className="h-4 w-4" />{tx('Try again')}</Button>
        </Card>
      )}

      {seesBookings && !failed && !day && (
        <div className="space-y-6" aria-busy>
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      )}

      {day && !failed && (
        <>
          <section aria-label={tx('To do')} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <TodoTile href="/dashboard/bookings?show=accept" icon={BellRing} label={tx('Bookings to accept')} count={day.requests} tone="warning" />
            <TodoTile href="/dashboard/bookings?show=out" icon={ArrowUpRight} label={tx('Cars leave today')} count={day.agenda.pickups.length} tone="info" />
            <TodoTile href="/dashboard/bookings?show=back" icon={ArrowDownLeft} label={tx('Cars come back today')} count={day.agenda.returns.length} tone="success" />
            <TodoTile href="/dashboard/bookings?show=late" icon={Clock} label={tx('Cars are late')} count={day.agenda.late.length} tone="danger" />
          </section>

          <div className="grid gap-6 lg:grid-cols-5 lg:gap-8">
            <div className="lg:col-span-3"><TodayCard agenda={day.agenda} /></div>
            <Card className="p-5 sm:p-6 lg:col-span-2">
              <Heading title={tx('Tasks')}>
                <Link href="/dashboard/tasks" className={link}>{tx('See all')}</Link>
              </Heading>
              {day.tasks.length === 0 ? (
                <p className="text-sm text-text-muted">{tx('No task right now. Well done.')}</p>
              ) : (
                <ul className="divide-y divide-hairline">
                  {day.tasks.slice(0, 6).map((task) => (
                    <li key={task.id} className="flex items-start gap-1 py-3">
                      <button
                        type="button"
                        onClick={() => finish(task)}
                        disabled={!can('booking.manage')}
                        aria-label={`${tx('Done')}: ${task.title}`}
                        title={tx('Done')}
                        className="group -my-1.5 -ms-2 flex h-11 w-11 shrink-0 items-center justify-center disabled:opacity-50"
                      >
                        <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-border text-transparent transition-colors group-hover:border-success group-hover:bg-success/10 group-hover:text-success"><Check className="h-4 w-4" /></span>
                      </button>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-foreground">{task.title}</span>
                        {task.description && <span className="block text-sm text-text-muted">{task.description}</span>}
                        {(task.priority === 'URGENT' || task.priority === 'HIGH') && (
                          <span className={cn('mt-0.5 block text-xs font-semibold', task.priority === 'URGENT' ? 'text-danger' : 'text-warning')}>
                            {tx(task.priority === 'URGENT' ? 'Urgent' : 'Important')}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}

      {booking && (
        <NewBookingModal
          isOpen
          onClose={() => setBooking(false)}
          onCreated={(id) => router.push(`/dashboard/bookings?booking=${id}`)}
        />
      )}
    </div>
  );
}
