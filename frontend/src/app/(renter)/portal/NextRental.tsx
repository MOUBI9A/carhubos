"use client";

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Phone } from 'lucide-react';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { useFormatter } from '@/i18n/format';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { fill, telLink, todayInMorocco } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { MoreDays } from './history/MoreDays';
import { ContractLink, LeftToPay } from './MoneyAndPaper';
import type { PortalBooking } from './types';

/** The car the client has now, or the next one. It is the first thing to see after logging in. */
function pick(all: PortalBooking[]): PortalBooking | undefined {
  const today = todayInMorocco();
  const first = (list: PortalBooking[]) => [...list].sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return (
    first(all.filter((b) => b.status === 'OVERDUE')) ??
    first(all.filter((b) => b.status === 'ACTIVE')) ??
    first(all.filter((b) => (b.status === 'APPROVED' || b.status === 'REQUESTED') && b.endDate.slice(0, 10) >= today))
  );
}

export function NextRental() {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const [booking, setBooking] = useState<PortalBooking | null>(null);
  const load = useCallback(() => {
    api.get<PortalBooking[]>('/portal/bookings').then((r) => setBooking(pick(r.data) ?? null), () => {});
  }, []);
  useEffect(load, [load]);
  if (!booking) return null;

  const { car, status } = booking;
  const phone = car.agency?.businessPhone;
  const [title, line] = {
    OVERDUE: ['This car should be back', 'It was planned for {day}. Call the agency now.'],
    ACTIVE: ['You have this car', 'Bring it back on {day}.'],
    APPROVED: ['Your next car', 'Take it on {day}. Bring your ID card and your driving licence.'],
    REQUESTED: ['Your request is waiting', 'The agency will answer soon.'],
  }[status as 'OVERDUE' | 'ACTIVE' | 'APPROVED' | 'REQUESTED'];
  const day = dates.long((status === 'APPROVED' ? booking.startDate : booking.endDate).slice(0, 10));

  return (
    <section aria-label={tx(title)} className="overflow-hidden rounded-2xl border border-hairline bg-surface sm:flex">
      <CarPhoto src={car.imageUrl} alt="" className="w-full shrink-0 sm:w-72" rounded="rounded-none" />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 p-5 sm:p-6">
        <h2 className={status === 'OVERDUE' ? 'text-sm font-semibold text-danger' : 'text-sm font-semibold text-primary'}>{tx(title)}</h2>
        <p className="text-xl font-semibold tracking-tight text-foreground">{car.brand} {car.model} <span className="text-base font-normal text-text-muted tabular">{car.licensePlate}</span></p>
        <p className="text-foreground">{fill(tx(line), { day })}</p>
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-text-muted">{car.agency?.name}, {format.number(Number(booking.totalPrice))} {tx('MAD')} <LeftToPay booking={booking} /></p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ContractLink booking={booking} strong />
          {phone && <a href={telLink(phone)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:border-primary"><Phone className="h-4 w-4" />{tx('Call the agency')}</a>}
          <MoreDays booking={booking} onAsked={load} />
          <Link href="/portal/history" className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-primary hover:underline">{tx('See my rentals')}</Link>
        </div>
      </div>
    </section>
  );
}
