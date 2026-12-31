"use client";

import { useTranslations } from 'next-intl';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CalendarDays, CalendarPlus, Car, ChevronLeft, ChevronRight, List, Plus, RefreshCw, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/Card';
import { PageHead } from '@/components/PageHead';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { NewBookingModal } from '@/components/booking/NewBookingWindow';
import { addDays, todayIso } from '@/components/booking/availability';
import { useDates } from '@/lib/useDates';
import { counted } from '@/i18n/count';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useBookings } from './useBookings';
import { BOOKING_STATUSES, BOOKING_STATUS_STYLES, type Booking, type BookingStatus } from './types';
import { firstDay, placeBar, mondayOf, monthGrid, shiftMonth, type CalendarView } from './calendar';
import { PlannerView } from './PlannerView';
import { MonthView } from './MonthView';
import { ListView } from './ListView';
import { isTodo, TodoList, type Todo } from './TodoList';
import { BookingDetails } from './BookingDetails';
import { CalendarLink } from './CalendarLink';
import { Can } from '@/components/Can';
import { useAuth } from '@/lib/contexts/AuthContext';

const VIEWS: Array<{ id: CalendarView; label: string; icon: React.ElementType }> = [
  { id: 'cars', label: 'By car', icon: Car },
  { id: 'month', label: 'Month', icon: CalendarDays },
  { id: 'list', label: 'List', icon: List },
];
const SPANS = [7, 14, 30] as const;
const VIEW_KEY = 'carhub.calendar';

export default function BookingsPage() {
  const { can } = useAuth();
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const dates = useDates();

  const [view, setView] = useState<CalendarView>('cars');
  const [span, setSpan] = useState<(typeof SPANS)[number]>(14);
  const [anchor, setAnchor] = useState(todayIso);
  const [status, setStatus] = useState<BookingStatus | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const searchBox = useRef<HTMLInputElement>(null);
  useEffect(() => { if (searching) searchBox.current?.focus(); }, [searching]);
  const [open, setOpen] = useState<Booking | null>(null);
  const [todo, setTodo] = useState<Todo | null>(null);
  const [round, setRound] = useState(0);
  const [creating, setCreating] = useState<{ carId?: string; startDate?: string } | null>(null);
  const [phoneCalendar, setPhoneCalendar] = useState(false);

  const show = (id: string) => void api.get<Booking>(`/bookings/${id}`).then((r) => setOpen(r.data)).catch(() => {});

  // Remember the view on this device; phones start with the list. Links can open
  // the booking form (?new=1) or one booking (?booking=…).
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(VIEW_KEY);
    } catch {}
    if (saved === 'cars' || saved === 'month' || saved === 'list') setView(saved);
    else if (window.innerWidth < 768) setView('list');
    const params = new URLSearchParams(window.location.search);
    if (params.get('new')) setCreating({});
    const id = params.get('booking');
    if (id) show(id);
    const list = params.get('show');
    if (isTodo(list)) setTodo(list);
    if (params.get('new') || id) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const chooseView = (next: CalendarView) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {}
  };

  const days = useMemo(() => {
    if (view !== 'cars') return monthGrid(anchor);
    const first = span === 7 ? mondayOf(anchor) : anchor;
    return Array.from({ length: span }, (_, i) => addDays(first, i));
  }, [view, span, anchor]);

  const { data, isLoading, error, refetch } = useBookings(
    `${days[0]}T00:00:00.000Z`,
    `${days[days.length - 1]}T23:59:59.999Z`,
  );

  const move = (step: 1 | -1) => setAnchor((d) => (view === 'cars' ? addDays(d, step * (span === 30 ? 14 : 7)) : shiftMonth(d, step)));
  const title = view === 'cars' ? `${dates.short(days[0])} – ${dates.short(days[days.length - 1])}` : dates.month(anchor);
  const today = todayIso();
  const atToday = view === 'cars' ? days.includes(today) && (span === 7 || anchor === today) : anchor.slice(0, 7) === today.slice(0, 7);

  const words = query.trim().toLowerCase();
  const matches = useCallback(
    (b: Booking) =>
      (status === 'ALL' ? b.status !== 'CANCELLED' : b.status === status) &&
      (!words ||
        `${b.customer.firstName} ${b.customer.lastName} ${b.customer.phone} ${b.car.brand} ${b.car.model} ${b.car.licensePlate}`
          .toLowerCase()
          .includes(words)),
    [status, words],
  );
  const inWindow = useMemo(
    () =>
      (data?.bookings ?? []).filter((b) =>
        view === 'cars'
          ? placeBar(b, days[0], days.length) !== null
          : view === 'month' || firstDay(b).slice(0, 7) === anchor.slice(0, 7) || (anchor.slice(0, 7) === todayIso().slice(0, 7) && (b.status === 'ACTIVE' || b.status === 'OVERDUE')),
      ),
    [data?.bookings, view, anchor, days],
  );
  const shown = useMemo(() => inWindow.filter(matches), [inWindow, matches]);
  const counts = useMemo(() => {
    const n = Object.fromEntries(BOOKING_STATUSES.map((s) => [s, 0])) as Record<BookingStatus, number>;
    inWindow.forEach((b) => n[b.status]++);
    return n;
  }, [inWindow]);
  const cars = useMemo(() => {
    // Late cars first, then the cars with bookings in these days, then the free ones.
    const rank = new Map<string, number>();
    inWindow.forEach((b) => {
      if (b.status === 'CANCELLED') return;
      const from = b.status === 'OVERDUE' ? 0 : Math.max(1, Date.parse(firstDay(b)));
      rank.set(b.carId, Math.min(rank.get(b.carId) ?? Infinity, from));
    });
    const all = [...(data?.cars ?? [])].sort((a, b) => (rank.get(a.id) ?? 9e15) - (rank.get(b.id) ?? 9e15));
    if (!words && status === 'ALL') return all;
    const withMatch = new Set(shown.map((b) => b.carId));
    return all.filter((c) => withMatch.has(c.id) || (!!words && status === 'ALL' && `${c.brand} ${c.model} ${c.licensePlate}`.toLowerCase().includes(words)));
  }, [data?.cars, inWindow, shown, words, status]);

  if (error) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-5 text-center">
        <AlertTriangle className="h-10 w-10 text-danger" />
        <div>
          <p className="text-lg font-semibold text-foreground">{tx('Connection problem')}</p>
          <p className="mt-1 text-sm text-text-muted">{tx('Please check your internet and try again.')}</p>
        </div>
        <Button variant="outline" onClick={refetch}>
          <RefreshCw className="h-4 w-4" /> {tx('Try again')}
        </Button>
      </div>
    );
  }

  const noCars = !isLoading && (data?.cars.length ?? 0) === 0;

  return (
    <div className="space-y-5 pb-10">
      <PageHead title={t('bookingPlanner')} text={tx('Who has which car, day by day')}>
        <Can right="settings.manage"><Button variant="outline" onClick={() => setPhoneCalendar(true)}>
          <CalendarPlus className="h-5 w-5" />
          {tx('In my phone calendar')}
        </Button></Can>
        <Can right="booking.create"><Button onClick={() => setCreating({})}>
          <Plus className="h-5 w-5" />
          {tx('New booking')}
        </Button></Can>
      </PageHead>
      <CalendarLink isOpen={phoneCalendar} onClose={() => setPhoneCalendar(false)} />

      {noCars ? (
        <Card className="flex flex-col items-center gap-5 py-14 text-center">
          <Car className="h-10 w-10 text-text-faint" />
          <div>
            <p className="text-lg font-semibold text-foreground">{tx('No cars yet')}</p>
            <p className="mx-auto mt-1 max-w-xs text-sm text-text-muted">{tx('Add your cars first. Bookings will then appear here.')}</p>
          </div>
          <Link href="/dashboard/fleet" className="inline-flex h-11 items-center gap-2 rounded-xl bg-action px-5 text-sm font-semibold text-action-foreground">
            <Plus className="h-4 w-4" /> {tx('Add cars')}
          </Link>
        </Card>
      ) : todo ? (
        <TodoList todo={todo} round={round} onOpen={setOpen} onAll={() => setTodo(null)} />
      ) : (
        <>
          {/* What you see, and when */}
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label={tx('View')} className="flex rounded-xl border border-hairline bg-surface p-1">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={view === v.id}
                  onClick={() => chooseView(v.id)}
                  className={cn(
                    'flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors sm:px-4',
                    view === v.id ? 'bg-primary text-primary-foreground' : 'text-text-muted hover:text-foreground',
                  )}
                >
                  <v.icon className="h-4 w-4" />
                  {tx(v.label)}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-hairline bg-surface p-1">
              <button type="button" onClick={() => move(-1)} aria-label={tx('Earlier')} className="flex h-10 w-10 items-center justify-center rounded-lg text-text-muted hover:bg-surface-raised hover:text-foreground">
                <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
              </button>
              <span className="min-w-36 text-center text-sm font-semibold text-foreground first-letter:uppercase" aria-live="polite">
                {title}
              </span>
              <button type="button" onClick={() => move(1)} aria-label={tx('Later')} className="flex h-10 w-10 items-center justify-center rounded-lg text-text-muted hover:bg-surface-raised hover:text-foreground">
                <ChevronRight className="h-5 w-5 rtl:rotate-180" />
              </button>
            </div>
            <Button variant="outline" disabled={atToday} className={atToday ? 'max-sm:hidden' : undefined} onClick={() => setAnchor(todayIso())}>
              {tx('Today')}
            </Button>

            {view === 'cars' && (
              <div role="group" aria-label={tx('Days shown')} className="hidden rounded-xl border border-hairline bg-surface p-1 md:flex">
                {SPANS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={span === n}
                    onClick={() => setSpan(n)}
                    className={cn(
                      'h-10 rounded-lg px-3 text-sm font-medium transition-colors',
                      span === n ? 'bg-primary/10 text-primary' : 'text-text-muted hover:text-foreground',
                    )}
                  >
                    {counted(n, tx('days'))}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Colours, and a filter at the same time */}
          <div className="flex flex-wrap items-center gap-3 lg:flex-nowrap">
            {/* Phones: the search waits behind its sign, so the list starts higher. */}
            <label className={cn('relative order-first w-full lg:order-last lg:ms-auto lg:w-64 lg:shrink-0', !searching && !query && 'max-sm:hidden')}>
              <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint" />
              <input
                ref={searchBox}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onBlur={() => setSearching(false)}
                placeholder={tx('Search a client or a car')}
                aria-label={tx('Search a client or a car')}
                className="h-12 w-full rounded-xl border border-hairline bg-surface pe-3 ps-10 text-sm text-foreground outline-none placeholder:text-text-faint focus:border-primary"
              />
            </label>
            <div className="-mx-4 flex max-w-[calc(100%+2rem)] gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:max-w-full sm:flex-wrap sm:px-0">
            {!searching && !query && (
              <button
                type="button"
                onClick={() => setSearching(true)}
                aria-label={tx('Search a client or a car')}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-text-muted sm:hidden"
              >
                <Search className="h-4 w-4" />
              </button>
            )}
            {(['ALL', ...BOOKING_STATUSES] as const).map((s) => {
              const on = status === s;
              // A colour that nobody has now only takes place.
              if (s !== 'ALL' && !on && !counts[s]) return null;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  title={s === 'ALL' ? undefined : tx(BOOKING_STATUS_STYLES[s].help)}
                  onClick={() => setStatus(on ? 'ALL' : s)}
                  className={cn(
                    'flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors',
                    on ? 'border-primary bg-primary/10 text-primary' : 'border-hairline bg-surface text-text-muted hover:text-foreground',
                  )}
                >
                  {s !== 'ALL' && <span className={cn('h-2.5 w-2.5 rounded-full', BOOKING_STATUS_STYLES[s].dot)} />}
                  {s === 'ALL' ? tx('All') : tx(BOOKING_STATUS_STYLES[s].label)}
                  <span className="text-text-muted">{s === 'ALL' ? inWindow.length - counts.CANCELLED : counts[s]}</span>
                </button>
              );
            })}
          </div>
          </div>

          {isLoading ? (
            <Card padding="none" className="space-y-3 p-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-lg" />
              ))}
            </Card>
          ) : view === 'cars' ? (
            <PlannerView cars={cars} bookings={shown} days={days} onOpen={setOpen} onCreate={(carId, startDate) => can('booking.create') && setCreating({ carId, startDate })} />
          ) : view === 'month' ? (
            <MonthView
              month={anchor}
              days={days}
              bookings={shown}
              carCount={data?.cars.length ?? 0}
              onOpen={setOpen}
              onCreate={(startDate) => can('booking.create') && setCreating({ startDate })}
            />
          ) : shown.length === 0 ? (
            <Card className="py-14 text-center">
              <p className="text-base font-semibold text-foreground">{tx('No bookings here')}</p>
              <p className="mt-1 text-sm text-text-muted">{tx('Try another month or another filter.')}</p>
            </Card>
          ) : (
            // Looking for somebody, or another month: every day is shown.
            <ListView key={anchor.slice(0, 7)} bookings={shown} today={today} whole={!!words || status !== 'ALL' || anchor.slice(0, 7) !== today.slice(0, 7)} onOpen={setOpen} />
          )}
        </>
      )}

      <BookingDetails
        booking={open}
        onClose={() => setOpen(null)}
        onChanged={() => {
          refetch();
          setRound((n) => n + 1);
        }}
      />
      <NewBookingModal
        isOpen={!!creating}
        initial={creating ?? undefined}
        onClose={() => setCreating(null)}
        onCreated={(id) => {
          refetch();
          show(id);
        }}
      />
    </div>
  );
}
