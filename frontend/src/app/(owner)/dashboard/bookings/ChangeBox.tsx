"use client";

import { useEffect, useMemo, useState } from 'react';
import { Check, MessageCircle, Pencil } from 'lucide-react';
import { Can } from '@/components/Can';
import { LockNotice } from '@/components/LockNotice';
import { addDays, isCarFree, todayIso } from '@/components/booking/availability';
import { bookingErrorText } from '@/components/booking/booking-errors';
import { Button } from '@/components/ui/Button';
import { counted } from '@/i18n/count';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { count } from '@/lib/numbers';
import { fill, whatsappLink } from '@/lib/site';
import { useCarLock } from '@/lib/useCarLock';
import { useDates } from '@/lib/useDates';
import type { FleetCar } from '../fleet/types';
import { firstDay, lastDay } from './calendar';
import { METHODS } from './MethodPick';
import type { Booking } from './types';

interface Look {
  free: boolean;
  days: number;
  before: number;
  /** The rental itself, without the extras. */
  rental: number;
  total: number;
  paid: number;
}
const cents = { maximumFractionDigits: 2 };
const field = 'mt-1 h-12 w-full rounded-xl border border-border bg-surface px-3 text-base text-foreground outline-none focus:border-primary disabled:opacity-60 sm:text-sm';

/** The client calls: other days, another car, another price. The new total is shown before it is saved. */
export function ChangeBox({ booking, onChanged, onOpen }: { booking: Booking; onChanged: (part: Partial<Booking>) => void; onOpen: (open: boolean) => void }) {
  const tx = useTx();
  const dates = useDates();
  const { can } = useAuth();
  const { showToast } = useToast();
  const old = { start: firstDay(booking), end: lastDay(booking) };
  const out = booking.status === 'ACTIVE' || booking.status === 'OVERDUE';
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(old.start);
  const [end, setEnd] = useState(old.end);
  const [carId, setCarId] = useState(booking.carId);
  /** null = the normal price; text = what was agreed with the client. */
  const [price, setPrice] = useState<string | null>(null);
  /** How the difference goes back when the client paid more than the new price. */
  const [backBy, setBackBy] = useState('CASH');
  const [cars, setCars] = useState<FleetCar[]>([]);
  const [others, setOthers] = useState<Booking[] | null>(null);
  const [look, setLook] = useState<Look | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ signAgain: boolean } | null>(null);
  // One big button at a time: while something changes, "Give the car" waits.
  useEffect(() => onOpen(open), [open, onOpen]);
  const lock = useCarLock('booking', open && carId !== booking.carId ? carId : null);

  const begin = () => {
    setStart(old.start);
    setEnd(old.end);
    setCarId(booking.carId);
    setPrice(null);
    setLook(null);
    setProblem('');
    setDone(null);
    setOpen(true);
  };

  const datesOk = !!start && !!end && end > start;
  useEffect(() => {
    if (!open || out) return;
    api.get<FleetCar[]>('/cars').then(({ data }) => setCars(data)).catch(() => undefined);
  }, [open, out]);

  // The server says what it costs and if the car is free; here nothing is calculated twice.
  useEffect(() => {
    if (!open || !datesOk) return;
    let live = true;
    const wait = setTimeout(async () => {
      try {
        const [answer, near] = await Promise.all([
          api.get<Look>(`/bookings/${booking.id}/change`, { params: { startDate: start, endDate: end, carId } }),
          out ? null : api.get<Booking[]>('/bookings', { params: { from: `${start}T00:00:00.000Z`, to: `${end}T23:59:59.999Z` } }),
        ]);
        if (!live) return;
        setLook(answer.data);
        setProblem(answer.data.free ? '' : tx('Another client has this car on these days.'));
        if (near) setOthers(near.data.filter((b) => b.id !== booking.id));
      } catch (err) {
        if (!live) return;
        const answer = (err as { response?: { data?: { message?: string } } }).response?.data;
        setLook(null);
        setProblem(/past/.test(String(answer?.message)) ? tx('The last day cannot be in the past.') : bookingErrorText(answer?.message, tx));
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [open, datesOk, start, end, carId, out, booking.id, tx]);

  const choices = useMemo(
    () => cars.filter((c) => c.id === booking.carId || (c.status !== 'OUT_OF_SERVICE' && others && isCarFree(c.id, start, end, others) && !c.documents?.some((d) => d.isMandatory && (d.status === 'EXPIRED' || new Date(d.expiryDate) < new Date())))),
    [cars, others, start, end, booking.carId],
  );
  const own = price === null ? null : Math.round(Number(price.replace(',', '.')) * 100) / 100;
  const total = look ? look.total - look.rental + (own ?? look.rental) : null;
  const moved = start !== old.start || end !== old.end || carId !== booking.carId;
  const changed = moved || (own !== null && !!look && own !== look.rental);
  const back = look ? Math.max(0, Math.round((look.paid - (own ?? look.rental)) * 100) / 100) : 0;
  const tooLow = back > 0 && !can('payment.verify');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (own !== null && !(own > 0)) return setProblem(tx('Write an amount in dirhams, for example 500.'));
    setBusy(true);
    try {
      const { data } = await api.patch<{ signAgain: boolean; booking: Booking }>(`/bookings/${booking.id}`, {
        ...(start !== old.start ? { startDate: start } : {}),
        ...(end !== old.end ? { endDate: end } : {}),
        ...(carId !== booking.carId ? { carId } : {}),
        ...(own !== null && look && own !== look.rental ? { price: own } : {}),
        ...(back > 0 ? { giveBack: backBy } : {}),
      });
      onChanged(data.booking);
      setOpen(false);
      setDone({ signAgain: data.signAgain });
      showToast('success', 'The booking is changed', '');
    } catch (err) {
      const answer = (err as { response?: { data?: { code?: string; message?: string } } }).response?.data;
      setProblem(answer?.code === 'CHECK_FIRST' ? tx('First confirm the money that the agent received.') : answer?.code === 'CAR_TAKEN' ? tx('Another client has this car on these days.') : bookingErrorText(answer?.message, tx));
    } finally {
      setBusy(false);
    }
  };

  if (booking.status === 'CANCELLED' || booking.status === 'COMPLETED') return null;

  if (done) {
    const chat = whatsappLink(
      booking.customer.phone,
      fill(tx('Hello {name}, your booking is changed: {car}, from {from} to {to}. Price: {price} MAD.'), { name: booking.customer.firstName, car: `${booking.car.brand} ${booking.car.model}`, from: dates.long(old.start), to: dates.long(old.end), price: count(booking.totalPrice, cents) }),
    );
    return (
      <div role="status" className="mt-2 rounded-2xl border border-success/30 bg-success/5 p-4 text-sm">
        <p className="flex items-center gap-2 font-semibold text-foreground"><Check className="h-4 w-4 text-success" />{tx('The booking is changed')}</p>
        {done.signAgain && <p className="mt-1 text-foreground">{tx('The client signed the old contract. Ask for a new signature below.')}</p>}
        {chat && <a href={chat} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 font-semibold text-foreground hover:border-primary"><MessageCircle className="h-4 w-4" />{tx('Tell the client on WhatsApp')}</a>}
      </div>
    );
  }

  return (
    <Can right="booking.manage">
      {!open ? (
        <button type="button" onClick={begin} className="flex min-h-10 items-center gap-2 text-start text-sm font-semibold text-primary hover:underline"><Pencil className="h-4 w-4 shrink-0" />{tx(out ? 'Change the last day or the price' : 'Change the days, the car or the price')}</button>
      ) : (
        <form onSubmit={save} noValidate className="mt-2 space-y-4 rounded-2xl border border-primary/40 bg-primary/5 p-4 sm:p-5">
          <h3 className="text-base font-semibold text-foreground">{tx('Change the booking')}</h3>
          <div className="grid grid-cols-2 items-end gap-3">
            <label className="block text-sm text-text-muted">
              {tx('The car leaves on')}
              <input
                type="date"
                disabled={out}
                value={start}
                onChange={(e) => {
                  const day = e.target.value;
                  // The client comes a day later: the rental keeps its number of days.
                  if (day && datesOk) setEnd(addDays(day, Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000)));
                  setStart(day);
                  setPrice(null);
                }}
                className={field}
              />
            </label>
            <label className="block text-sm text-text-muted">
              {tx('The car comes back on')}
              <input type="date" min={out && todayIso() > old.start ? todayIso() : start ? addDays(start, 1) : undefined} value={end} onChange={(e) => { setEnd(e.target.value); setPrice(null); }} className={field} />
            </label>
          </div>
          {!out && (
            <label className="block text-sm text-text-muted">
              {tx('Car, with its price for one day')}
              <select value={carId} onChange={(e) => { setCarId(e.target.value); setPrice(null); }} className={field}>
                {!choices.length && <option value={booking.carId}>{booking.car.brand} {booking.car.model}</option>}
                {choices.map((c) => <option key={c.id} value={c.id}>{c.brand} {c.model}, {count(Number(c.pricePerDay))} {tx('MAD')} ({c.licensePlate})</option>)}
              </select>
              <span className="mt-1 block text-xs">{tx('Only the cars that are free on these days are here.')}</span>
            </label>
          )}
          {lock.by && <LockNotice by={lock.by} kind="booking" />}
          {can('payment.verify') && (
            <label className="block text-sm text-text-muted">
              {tx(booking.extras?.length ? 'Price of the rental, without the extras (MAD)' : 'Price of the rental (MAD)')}
              <input type="number" min={1} step="0.01" inputMode="decimal" disabled={!look} value={price ?? (look ? String(look.rental) : '')} onChange={(e) => setPrice(e.target.value)} className={field} />
            </label>
          )}
          {datesOk && !problem && total !== null && (
            <p aria-live="polite" className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-xl bg-surface p-3.5 text-sm text-text-muted">
              <span>{counted(look!.days, tx(look!.days === 1 ? 'day' : 'days'))}{Number(look!.before) !== total && <>, {fill(tx('before: {n} MAD'), { n: count(look!.before, cents) })}</>}</span>
              <strong className="text-lg font-semibold tabular text-foreground">{count(total, cents)} {tx('MAD')}</strong>
            </p>
          )}
          {back > 0 && !tooLow && !problem && datesOk && (
            <div className="rounded-xl bg-surface p-3.5 text-sm">
              <p className="font-medium text-foreground">{fill(tx('The client paid {paid} MAD. Give back {n} MAD.'), { paid: count(look!.paid, cents), n: count(back, cents) })}</p>
              <label className="mt-2 block text-text-muted">
                {tx('How?')}
                <select value={backBy} onChange={(e) => setBackBy(e.target.value)} className={field}>{METHODS.map(([key, word]) => <option key={key} value={key}>{tx(word)}</option>)}</select>
              </label>
            </div>
          )}
          {(problem || tooLow || (!datesOk && start && end)) && (
            <p role="alert" className="text-sm font-medium text-danger">
              {problem || (tooLow ? fill(tx('The client already paid {n} MAD. The price cannot be lower.'), { n: count(look!.paid, cents) }) : tx('The car must come back after it leaves.'))}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{tx('Back')}</Button>
            <Button type="submit" isLoading={busy} disabled={!changed || !datesOk || !look || !look.free || tooLow || !!lock.by}>{tx(back > 0 ? 'Save, I gave it back' : 'Save the change')}</Button>
          </div>
        </form>
      )}
    </Can>
  );
}
