"use client";

import { useFormatter } from '@/i18n/format';
import { ChevronRight, MapPin } from 'lucide-react';
import { whereAndWhen } from '@/components/booking/PlaceAndHour';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import { firstDay, lastDay } from './calendar';
import { BOOKING_STATUS_STYLES, type Booking, type BookingStatus } from './types';

export function StatusChip({ status, className }: { status: BookingStatus; className?: string }) {
  const tx = useTx();
  const style = BOOKING_STATUS_STYLES[status];
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium', style.chip, className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} />
      {tx(style.label)}
    </span>
  );
}

/** The client has the car, or gave it back, and a bill is still open. */
const mustPay = (b: Booking) => ['ACTIVE', 'OVERDUE', 'COMPLETED'].includes(b.status) && !!b.invoices?.some((i) => i.status === 'DUE' || i.status === 'PARTIAL');

/** One booking in a list: who, which car, when, how much. */
export function BookingRow({ booking, onOpen }: { booking: Booking; onOpen: (b: Booking) => void }) {
  const dates = useDates();
  const format = useFormatter();
  const tx = useTx();
  // Before the car leaves: where and when it is given. While it is out: where and when it comes back.
  const leaving = booking.status === 'REQUESTED' || booking.status === 'APPROVED';
  const where = booking.status === 'COMPLETED' || booking.status === 'CANCELLED' ? '' : whereAndWhen(leaving ? booking.giveTime : booking.backTime, leaving ? booking.givePlace : booking.backPlace);
  return (
    <button
      type="button"
      onClick={() => onOpen(booking)}
      className="group flex w-full items-center gap-3 px-3 py-3 text-start transition-colors hover:bg-surface-raised sm:gap-4 sm:px-4"
    >
      <CarPhoto src={booking.car.imageUrl} alt="" rounded="rounded-lg" className="w-16 shrink-0" />
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block truncate text-sm font-semibold text-foreground">
          {booking.customer.firstName} {booking.customer.lastName}
        </span>
        <span dir="auto" className="block truncate text-sm text-text-muted">
          {booking.car.brand} {booking.car.model}
        </span>
        <span className="mt-0.5 block text-xs text-text-faint sm:hidden">
          {dates.short(firstDay(booking))} – {dates.short(lastDay(booking))}
        </span>
        {where && (
          <span dir="auto" className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-medium text-foreground">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="min-w-0 truncate">{where}</span>
          </span>
        )}
      </span>
      <span className="hidden w-44 shrink-0 text-sm text-text-muted sm:block">
        {dates.short(firstDay(booking))} – {dates.short(lastDay(booking))}
      </span>
      <span className="hidden w-28 shrink-0 text-end text-sm font-medium tabular text-foreground md:block">
        {format.number(booking.totalPrice)} {tx('MAD')}
      </span>
      <span className="flex w-auto flex-col items-end gap-1 sm:w-28">
        <StatusChip status={booking.status} />
        {mustPay(booking) && <span className="text-xs font-medium text-warning">{tx(booking.invoices?.some((i) => i.status === 'PAID' || i.status === 'PARTIAL') ? 'Paid in part' : 'Not paid')}</span>}
      </span>
      <ChevronRight className="hidden h-4 w-4 shrink-0 text-text-faint group-hover:text-primary rtl:rotate-180 sm:block" />
    </button>
  );
}
