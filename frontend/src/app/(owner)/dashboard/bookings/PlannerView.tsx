"use client";

import { useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { todayIso } from '@/components/booking/availability';
import { useDates } from '@/lib/useDates';
import { counted } from '@/i18n/count';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import type { FleetCar } from '../fleet/types';
import { BOOKING_STATUS_STYLES, type Booking } from './types';
import { firstDay, keepsCar, lastDay, placeBar } from './calendar';

const MIN_DAY_WIDTH: Record<number, number> = { 7: 104, 14: 62, 30: 40 };

/** One line per car, one column per day. Click a bar to open it, or an empty day to book it. */
/** Each bar of a car, with the days its name may use: up to the next rental of the car, or the end of the screen. */
function roomFor(list: Booking[], days: string[]) {
  const bars = list
    .flatMap((b) => {
      const bar = placeBar(b, days[0], days.length);
      return bar ? [{ b, bar }] : [];
    })
    .sort((x, y) => x.bar.start - y.bar.start);
  return bars.map((x, n) => ({ ...x, room: (bars[n + 1]?.bar.start ?? days.length) - x.bar.start }));
}

export function PlannerView({
  cars,
  bookings,
  days,
  onOpen,
  onCreate,
}: {
  cars: FleetCar[];
  bookings: Booking[];
  days: string[];
  onOpen: (b: Booking) => void;
  onCreate: (carId: string, day: string) => void;
}) {
  const tx = useTx();
  const dates = useDates();
  const today = todayIso();
  const boxRef = useRef<HTMLDivElement>(null);
  const min = MIN_DAY_WIDTH[days.length] ?? 62;
  const columns = `repeat(${days.length}, minmax(${min}px, 1fr))`;

  const byCar = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const b of bookings) map.set(b.carId, [...(map.get(b.carId) ?? []), b]);
    return map;
  }, [bookings]);
  const out = useMemo(
    () => days.map((day) => new Set(bookings.filter((b) => b.status !== 'CANCELLED' && keepsCar(b, day)).map((b) => b.carId)).size),
    [bookings, days],
  );

  useEffect(() => {
    boxRef.current?.scrollTo({ left: 0 });
  }, [days]);

  const weekend = (day: string) => [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
  const dayTint = (day: string) => (day === today ? 'bg-primary/[0.07]' : weekend(day) ? 'bg-foreground/[0.025]' : '');

  return (
    <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft">
      <div ref={boxRef} className="max-h-[70vh] overflow-auto overscroll-x-contain">
        <div className="min-w-max">
          {/* Days */}
          <div className="sticky top-0 z-30 flex border-b border-hairline bg-surface">
            <div className="sticky start-0 z-10 flex w-36 shrink-0 items-end border-e border-hairline bg-surface px-3 pb-2 text-sm text-text-muted sm:w-56 sm:px-4">
              {counted(cars.length, tx('cars'))}
            </div>
            <div className="grid flex-1" style={{ gridTemplateColumns: columns }}>
              {days.map((day, i) => {
                const share = cars.length ? out[i] / cars.length : 0;
                return (
                  <div key={day} className={cn('border-e border-hairline px-1 pb-2 pt-2.5 text-center last:border-e-0', dayTint(day))}>
                    <p className={cn('text-xs', day === today ? 'font-semibold text-primary' : 'text-text-muted')}>{dates.weekday(day)}</p>
                    <p className="mt-0.5">
                      <span
                        className={cn(
                          'inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-semibold',
                          day === today ? 'bg-primary text-primary-foreground' : 'text-foreground',
                        )}
                      >
                        {dates.dayNumber(day)}
                      </span>
                    </p>
                    <p
                      className="mx-auto mt-1.5 h-1.5 w-full max-w-10 overflow-hidden rounded-full bg-surface-raised"
                      title={`${out[i]} ${tx('of')} ${cars.length} ${tx('cars with clients')}`}
                    >
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${share * 100}%` }} />
                    </p>
                    <span className="sr-only">
                      {out[i]} {tx('of')} {cars.length} {tx('cars with clients')}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cars */}
          {cars.map((car) => (
            <div key={car.id} className="flex border-b border-hairline last:border-b-0">
              <Link
                href={`/dashboard/fleet/${car.id}`}
                className="group sticky start-0 z-20 flex h-[60px] w-36 shrink-0 items-center gap-3 border-e border-hairline bg-surface px-3 hover:bg-surface-raised sm:w-56 sm:px-4"
              >
                <CarPhoto src={car.imageUrl} alt="" rounded="rounded-lg" className="hidden w-14 shrink-0 sm:block" />
                <span className="min-w-0">
                  <span dir="auto" className="block truncate text-sm font-medium text-foreground group-hover:text-primary">
                    {car.brand} {car.model}
                  </span>
                  <span dir="ltr" className="block truncate text-xs text-text-faint rtl:text-end">
                    {car.licensePlate}
                  </span>
                </span>
              </Link>
              <div className="relative grid flex-1" style={{ gridTemplateColumns: columns }}>
                {days.map((day) => (
                  <button
                    key={day}
                    type="button"
                    disabled={day < today || car.status === 'OUT_OF_SERVICE'}
                    onClick={() => onCreate(car.id, day)}
                    aria-label={`${tx('New booking')}: ${car.brand} ${car.model}, ${dates.long(day)}`}
                    tabIndex={-1}
                    className={cn(
                      'group/cell flex h-[60px] items-center justify-center border-e border-hairline last:border-e-0 enabled:hover:bg-primary/10',
                      dayTint(day),
                    )}
                  >
                    <Plus className="h-4 w-4 text-primary opacity-0 group-enabled/cell:group-hover/cell:opacity-100" />
                  </button>
                ))}
                {roomFor(byCar.get(car.id) ?? [], days).map(({ b, bar, room }) => {
                  const style = BOOKING_STATUS_STYLES[b.status];
                  const name = `${b.customer.firstName} ${b.customer.lastName}`;
                  // A short bar (a rental that ends today) has no place for a name: the name goes on over the free days after it.
                  const wide = bar.span * min < 120 && room > bar.span;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onOpen(b)}
                      title={`${name} – ${dates.short(firstDay(b))} – ${dates.short(lastDay(b))} – ${tx(style.label)}`}
                      aria-label={`${name}, ${car.brand} ${car.model}, ${dates.long(firstDay(b))} – ${dates.long(lastDay(b))}, ${tx(style.label)}`}
                      className={cn(
                        'absolute top-2 bottom-2 z-10 flex min-w-0 items-center border-s-4 px-2 text-start text-foreground transition-shadow hover:shadow-md',
                        wide ? 'overflow-visible' : 'overflow-hidden',
                        style.block,
                        bar.cutStart ? 'rounded-s-none border-s-0' : 'rounded-s-md',
                        bar.cutEnd ? 'rounded-e-none' : 'rounded-e-md',
                      )}
                      style={{
                        insetInlineStart: `calc(${(bar.start / days.length) * 100}% + ${bar.cutStart ? 0 : 2}px)`,
                        width: `calc(${(bar.span / days.length) * 100}% - ${bar.cutEnd ? 2 : 4}px)`,
                      }}
                    >
                      <span className={cn('block min-w-0', wide && 'pointer-events-none shrink-0')} style={wide ? { width: `calc(${(room / bar.span) * 100}% - 4px)` } : undefined}>
                        <span dir="auto" className="block truncate text-sm font-medium leading-tight">{name}</span>
                        {(wide ? room : bar.span) * min >= 110 && <span dir="auto" className="block truncate text-xs text-text-muted">{tx(style.label)}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
