"use client";

import { useState } from 'react';
import { MapPin, Pencil, StickyNote } from 'lucide-react';
import { Can } from '@/components/Can';
import { Button } from '@/components/ui/Button';
import { PlaceAndHour, whereAndWhen } from '@/components/booking/PlaceAndHour';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { Part } from './Part';
import type { Booking } from './types';

type Fields = 'givePlace' | 'giveTime' | 'backPlace' | 'backTime' | 'note';

/**
 * Where and at what hour the car is given and taken back, and a word for the team.
 * The team sees it on the first page the day the car leaves, in the phone calendar and on the contract.
 */
export function HandoverBox({ booking, onChanged }: { booking: Booking; onChanged: (part: Partial<Booking>) => void }) {
  const tx = useTx();
  const { showToast } = useToast();
  const now: Record<Fields, string> = {
    givePlace: booking.givePlace ?? '',
    giveTime: booking.giveTime ?? '',
    backPlace: booking.backPlace ?? '',
    backTime: booking.backTime ?? '',
    note: booking.note ?? '',
  };
  const [form, setForm] = useState<typeof now | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: Fields) => (value: string) => setForm((old) => (old ? { ...old, [key]: value } : old));

  const give = whereAndWhen(now.giveTime, now.givePlace);
  const back = whereAndWhen(now.backTime, now.backPlace);
  const closed = booking.status === 'CANCELLED';

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    try {
      const { data } = await api.patch<Booking>(`/bookings/${booking.id}/handover`, form);
      onChanged({ givePlace: data.givePlace, giveTime: data.giveTime, backPlace: data.backPlace, backTime: data.backTime, note: data.note });
      setForm(null);
      showToast('success', 'Details saved', 'The team sees it on the day the car leaves.');
    } catch {
      showToast('danger', 'Not saved', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Part name="where" title="Place and hour" status={<span dir="auto" className="truncate">{give || tx('At the agency')}</span>}>
      {form ? (
        <form onSubmit={save} className="space-y-4 rounded-xl bg-surface-raised p-4">
          <PlaceAndHour what="The car is given" place={form.givePlace} time={form.giveTime} onPlace={set('givePlace')} onTime={set('giveTime')} />
          <PlaceAndHour what="The car comes back" place={form.backPlace} time={form.backTime} onPlace={set('backPlace')} onTime={set('backTime')} />
          <label className="block text-sm text-text-muted">
            {tx('A word for the team (flight number, the client is late…)')}
            <textarea dir="auto" value={form.note} maxLength={300} rows={2} onChange={(e) => set('note')(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-base text-foreground outline-none focus:border-primary sm:text-sm" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setForm(null)}>{tx('Back')}</Button>
            <Button type="submit" isLoading={busy}>{tx('Save')}</Button>
          </div>
        </form>
      ) : (
        <div className="space-y-2 text-sm">
          <dl className="space-y-1">
            <div className="flex justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-text-muted"><MapPin className="h-4 w-4 shrink-0" />{tx('The car is given')}</dt>
              <dd dir="auto" className="min-w-0 break-words text-end text-foreground">{give || tx('At the agency')}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-text-muted"><MapPin className="h-4 w-4 shrink-0" />{tx('The car comes back')}</dt>
              <dd dir="auto" className="min-w-0 break-words text-end text-foreground">{back || tx('At the agency')}</dd>
            </div>
          </dl>
          {now.note && (
            <p dir="auto" className="flex gap-2 rounded-xl bg-warning/10 px-3 py-2 text-foreground"><StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-warning" />{now.note}</p>
          )}
          {!closed && (
            <Can right="booking.manage">
              <button type="button" onClick={() => setForm(now)} className="flex min-h-10 items-center gap-1.5 text-start font-semibold text-primary hover:underline">
                <Pencil className="h-4 w-4 shrink-0" />
                {tx(give || back || now.note ? 'Change' : 'Write the place, the hour or a note')}
              </button>
            </Can>
          )}
        </div>
      )}
    </Part>
  );
}
