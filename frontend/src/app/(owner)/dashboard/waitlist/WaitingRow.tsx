"use client";

import { CalendarPlus, Check, MessageCircle, Phone, Trash2 } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/lib/contexts/AuthContext';
import { count } from '@/lib/numbers';
import { fill, showPhone, telLink, whatsappLink } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { CAR_KIND, word } from '@/lib/words';
import { counted } from '@/i18n/count';
import { useTx } from '@/i18n/tx';
import type { Waiting } from './types';

const small = 'flex h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-foreground/5';

/** One client who waits: what they want, if a car is free now, and the three things you can do. */
export function WaitingRow({ item, busy, onBook, onLost }: { item: Waiting; busy: boolean; onBook: () => void; onLost: () => void }) {
  const tx = useTx();
  const dates = useDates();
  const { can, user } = useAuth();
  const over = item.freeCars === null;
  const free = item.freeCars ?? 0;
  const days = { from: dates.medium(item.requestedStartDate), to: dates.medium(item.requestedEndDate) };
  const said = { from: dates.long(item.requestedStartDate), to: dates.long(item.requestedEndDate) };
  const chat = whatsappLink(item.customerPhone, fill(tx(free ? 'Hello {name}, this is {agency}. A car is free from {from} to {to}. Do you still want it?' : 'Hello {name}, this is {agency}. Do you still need a car from {from} to {to}?'), { name: item.customerName.split(' ')[0], agency: user?.agencyName ?? '', ...said }));

  return (
    <li className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-4">
        <Avatar name={item.customerName} size={40} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span dir="auto" className="font-semibold text-foreground">{item.customerName}</span>
            <span className="tabular text-sm font-semibold text-foreground">{count(item.potentialRevenue)} {tx('MAD')}</span>
          </p>
          <p className="text-sm text-text-muted">{tx(word(CAR_KIND, item.requestedCarType))}, {days.from} – {days.to}</p>
          <p className="text-sm text-text-muted"><bdi dir="ltr">{showPhone(item.customerPhone)}</bdi></p>
          {free > 0 ? (
            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-success">
              <Check className="h-4 w-4 shrink-0" />{counted(free, tx(free === 1 ? 'car is free on these days' : 'cars are free on these days'))}
            </p>
          ) : (
            <p className="mt-1 text-sm text-text-muted">{tx(over ? 'These days are over' : 'No car is free on these days yet')}</p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 lg:shrink-0">
        {can('booking.create') && free > 0 && (
          <Button className="h-11 max-sm:w-full" onClick={onBook} disabled={busy}><CalendarPlus className="h-4 w-4" />{tx('New booking')}</Button>
        )}
        <a href={telLink(item.customerPhone)} className={`${small} max-sm:flex-1`}><Phone className="h-4 w-4 shrink-0" />{tx('Call')}</a>
        {chat && <a href={chat} target="_blank" rel="noopener noreferrer" className={`${small} max-sm:flex-1`}><MessageCircle className="h-4 w-4 shrink-0" />WhatsApp</a>}
        {can('customer.manage') && (
          <button type="button" onClick={onLost} disabled={busy} aria-label={`${tx('Remove from the list')}: ${item.customerName}`} className="flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50">
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </li>
  );
}
