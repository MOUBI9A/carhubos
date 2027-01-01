"use client";

import { useState } from 'react';
import { CalendarPlus, Check, Clock, X } from 'lucide-react';
import { useFormatter } from '@/i18n/format';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/lib/contexts/ToastContext';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { addDays } from '@/components/booking/availability';
import api from '@/lib/api';
import { quote, readRules } from '@/lib/price';
import { lessOff } from '@/lib/care';
import { todayInMorocco } from '@/lib/site';
import { cn } from '@/lib/utils';
import type { PortalBooking } from '../types';

/** "Can I keep the car longer?": the client asks here, the agency says yes or no. */
export function MoreDays({ booking, onAsked }: { booking: PortalBooking; onAsked: () => void }) {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(1);
  const [busy, setBusy] = useState(false);

  const last = booking.extensions?.[0];
  const hasCar = booking.status === 'ACTIVE' || booking.status === 'OVERDUE';
  const end = booking.endDate.slice(0, 10);
  const rules = readRules(booking.car.agency?.prices);
  const until = (last: string) => quote(Number(booking.car.pricePerDay ?? 0), booking.startDate.slice(0, 10), last, rules).total;
  const less = (last: string) => lessOff(until(last), booking.offPercent ?? 0);
  // A late car is counted from today: a last day in the past helps nobody.
  const from = end < todayInMorocco() ? todayInMorocco() : end;
  const newEnd = addDays(from, days);
  const price = Math.max(0, less(newEnd) - less(end));

  if (!hasCar) return null;
  if (last?.status === 'PENDING')
    return (
      <p className="flex items-center gap-2 text-sm text-text-muted">
        <Clock className="h-4 w-4 text-warning" /> {tx('You asked to keep the car until')} {dates.medium(last.newEndDate).replace(/\.$/, '')}. {tx('The agency will answer soon.')}
      </p>
    );

  const ask = async () => {
    setBusy(true);
    try {
      await api.post(`/portal/bookings/${booking.id}/extension`, { newEndDate: newEnd });
      showToast('success', tx('Your question is sent'), tx('The agency will answer soon.'));
      setOpen(false);
      onAsked();
    } catch (err: any) {
      showToast(
        'danger',
        tx('Your question was not sent'),
        err?.response?.data?.code === 'CAR_TAKEN_AFTER' ? tx('Another client has this car on these days. Try fewer days, or call the agency.') : tx('Please try again.'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" onClick={() => setOpen(true)}>
        <CalendarPlus className="h-4 w-4" /> {tx('Keep the car longer')}
      </Button>
      {last?.status === 'ACCEPTED' && (
        <span className="flex items-center gap-1.5 text-sm text-success">
          <Check className="h-4 w-4" /> {tx('The agency said yes to more days.')}
        </span>
      )}
      {last?.status === 'REFUSED' && (
        <span className="flex items-center gap-1.5 text-sm text-text-muted">
          <X className="h-4 w-4 text-danger" /> {tx('The agency could not give more days.')}
        </span>
      )}
      <Modal isOpen={open} onClose={() => setOpen(false)} title={tx('Keep the car longer')} description={`${booking.car.brand} ${booking.car.model}`}>
        <p className="text-sm font-medium text-foreground">{tx('How many more days?')}</p>
        <div role="radiogroup" aria-label={tx('How many more days?')} className="mt-3 grid grid-cols-5 gap-2">
          {[1, 2, 3, 5, 7].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={days === n}
              onClick={() => setDays(n)}
              className={cn(
                'h-14 rounded-xl border text-lg font-semibold transition-colors',
                days === n ? 'border-primary bg-primary/10 text-primary' : 'border-border text-text-muted hover:text-foreground',
              )}
            >
              +{n}
            </button>
          ))}
        </div>
        <dl className="mt-5 divide-y divide-hairline text-sm">
          <div className="flex justify-between gap-4 py-3">
            <dt className="text-text-muted">{tx('New last day')}</dt>
            <dd className="font-semibold text-foreground">{dates.long(newEnd)}</dd>
          </div>
          {price > 0 && (
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-text-muted">{tx('To pay more')}</dt>
              <dd className="font-semibold text-foreground">{format.number(price)} {tx('MAD')}</dd>
            </div>
          )}
        </dl>
        <p className="mt-2 text-sm text-text-muted">{tx('Nothing changes until the agency says yes.')}</p>
        <Button size="lg" className="mt-5 w-full" isLoading={busy} onClick={ask}>
          {tx('Ask the agency')}
        </Button>
      </Modal>
    </div>
  );
}
