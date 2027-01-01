"use client";

import { useState } from 'react';
import { useFormatter } from '@/i18n/format';
import { Plus, X } from 'lucide-react';
import { Can } from '@/components/Can';
import { Button } from '@/components/ui/Button';
import { bookingDays } from '@/components/booking/availability';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { EXTRA_WORD, extraTitle, type BookingExtra } from '@/lib/extras';
import { extraPrice, type ExtraKind, type PriceRules } from '@/lib/price';
import { fill } from '@/lib/site';
import { WHY } from '@/lib/care';
import { cn } from '@/lib/utils';
import { firstDay, lastDay } from './calendar';
import type { Booking } from './types';

/** What the team adds by hand. Late days, kilometers and fines come by themselves. */
const BY_HAND: ExtraKind[] = ['CHILD_SEAT', 'SECOND_DRIVER', 'AIRPORT', 'DELIVERY', 'FUEL', 'CLEANING', 'DAMAGE', 'OTHER'];

const OWED: ExtraKind[] = ['LATE', 'KM', 'DAMAGE', 'FINE'];

/** The bill of a rental, line by line, and a way to add one more cost. */
export function BillLines({ booking, rules, onChanged }: { booking: Booking; rules: PriceRules; onChanged: (part: Partial<Booking>) => void }) {
  const tx = useTx();
  const format = useFormatter();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ExtraKind | null>(null);
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const extras = booking.extras ?? [];
  const rental = booking.totalPrice - extras.reduce((sum, e) => sum + Number(e.amount), 0);
  const money = (n: number) => `${format.number(n)} ${tx('MAD')}`;

  const choose = (k: ExtraKind) => {
    setKind(k);
    const known = rules.extras[k];
    setAmount(known ? String(extraPrice(known, bookingDays(firstDay(booking), lastDay(booking)))) : '');
  };

  const take = (data: { totalPrice: number; extras: BookingExtra[] }) => onChanged({ totalPrice: Number(data.totalPrice), extras: data.extras });

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kind || !(Number(amount) > 0)) {
      showToast('danger', tx('Something is missing'), tx('Choose what it is, then write the amount.'));
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post(`/bookings/${booking.id}/extras`, { kind, amount: Number(amount), label: label.trim() || undefined });
      take(data);
      showToast('success', tx('Added to the bill'), `${tx(EXTRA_WORD[kind])}, ${money(Number(amount))}`);
      setOpen(false);
      setKind(null);
      setAmount('');
      setLabel('');
    } catch {
      showToast('danger', tx('Not added'), tx('Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (extra: BookingExtra) => {
    setBusy(true);
    try {
      const { data } = await api.delete(`/bookings/${booking.id}/extras/${extra.id}`);
      take(data);
      showToast('success', tx('Taken off the bill'), extraTitle(extra, tx));
    } catch (err) {
      const paid = (err as { response?: { status?: number } }).response?.status === 409;
      showToast('danger', tx('Not changed'), tx(paid ? 'The client already paid this line.' : 'Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t border-hairline pt-3 text-sm">
      <dl className="space-y-1.5">
        {extras.length > 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">{tx('Rental')}</dt>
            <dd className="text-foreground">{money(rental)}</dd>
          </div>
        )}
        {extras.map((e) => (
          <div key={e.id} className="flex items-center justify-between gap-4">
            <dt className="min-w-0 text-text-muted">{extraTitle(e, tx)}</dt>
            <dd className="flex shrink-0 items-center gap-1 text-foreground">
              {money(Number(e.amount))}
              {/* What the client owes (late, kilometers, damage, fine): the owner or a manager decides. */}
              <Can right={OWED.includes(e.kind) ? 'payment.verify' : 'booking.manage'}>
                <button type="button" disabled={busy} onClick={() => remove(e)} aria-label={`${tx('Take off the bill')}: ${extraTitle(e, tx)}`} title={tx('Take off the bill')} className="-me-2 flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger">
                  <X className="h-4 w-4" />
                </button>
              </Can>
            </dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 pt-1">
          <dt className="font-semibold text-foreground">{tx('Total price')}{!!booking.offPercent && <span className="block font-normal text-success">{fill(tx('{n}% less'), { n: booking.offPercent })} ({tx(WHY[booking.offWhy ?? ''] ?? 'gift')})</span>}</dt>
          <dd className="text-base font-semibold text-foreground">{money(booking.totalPrice)}</dd>
        </div>
      </dl>
      {booking.status !== 'CANCELLED' && (
        <Can right="booking.manage">
          {!open ? (
            <button type="button" onClick={() => setOpen(true)} className="mt-1 flex h-10 items-center gap-2 text-sm font-semibold text-primary hover:underline">
              <Plus className="h-4 w-4" /> {tx('Add an extra cost')}
            </button>
          ) : (
            <form onSubmit={add} className="mt-3 space-y-3 rounded-2xl bg-surface-raised p-4">
              <div role="group" aria-label={tx('What is it?')} className="flex flex-wrap gap-2">
                {BY_HAND.map((k) => (
                  <button key={k} type="button" aria-pressed={kind === k} onClick={() => choose(k)} className={cn('min-h-10 rounded-full border px-3.5 font-medium', kind === k ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface text-foreground hover:border-primary/60')}>
                    {tx(EXTRA_WORD[k])}
                  </button>
                ))}
              </div>
              {kind && (
                <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-2">
                  <label className="text-text-muted">
                    {tx('Amount (MAD)')}
                    <input autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} type="number" min={1} step="0.01" inputMode="decimal" className="mt-1 h-11 w-full rounded-xl border border-border bg-surface px-3 text-foreground outline-none focus:border-primary" />
                  </label>
                  <label className="text-text-muted">
                    {tx('Note (optional)')}
                    <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} className="mt-1 h-11 w-full rounded-xl border border-border bg-surface px-3 text-foreground outline-none focus:border-primary" />
                  </label>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>{tx('Back')}</Button>
                <Button type="submit" disabled={!kind} isLoading={busy}>{tx('Add to the bill')}</Button>
              </div>
            </form>
          )}
        </Can>
      )}
    </div>
  );
}
