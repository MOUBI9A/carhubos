"use client";

import { useState } from 'react';
import { useFormatter } from '@/i18n/format';
import { useAuth } from '@/lib/contexts/AuthContext';
import { Button } from '@/components/ui/Button';
import { bookingDays } from '@/components/booking/availability';
import { useTx } from '@/i18n/tx';
import { FUEL_STEPS, fuelWord } from '@/lib/extras';
import { extraKm, type PriceRules } from '@/lib/price';
import { fill } from '@/lib/site';
import { cn } from '@/lib/utils';
import { firstDay, lastDay } from './calendar';
import type { Booking } from './types';

export interface DeskAnswer {
  km?: number;
  fuel?: number;
  chargeKm?: boolean;
  /** MAD for the missing fuel. */
  fuelCost?: number;
  /** The agency has the deposit in the hand. */
  depositReceived?: boolean;
}

/** Two quick questions when a car leaves or comes back: the kilometers and the fuel. */
export function DeskStep({ booking, back, rules, busy, missing, onDone, onCancel }: { booking: Booking; back: boolean; rules: PriceRules; busy: boolean; missing: string[]; onDone: (a: DeskAnswer) => void; onCancel: () => void }) {
  const tx = useTx();
  const format = useFormatter();
  const { can } = useAuth();
  // Somebody filmed the car already: the kilometers and the fuel are known.
  const filmed = booking.guardianReports?.find((r) => r.phase === (back ? 'IN' : 'OUT'));
  const known = filmed?.mileage ?? (back ? undefined : (booking.kmOut ?? booking.car.mileage));
  const [km, setKm] = useState(known ? String(known) : '');
  const [fuel, setFuel] = useState<number | null>(filmed?.fuelLevel ?? (back ? null : (booking.fuelOut ?? null)));
  const waitsDeposit = !back && booking.depositStatus === 'PENDING' && booking.depositAmount > 0;
  const [gotDeposit, setGotDeposit] = useState(false);
  const [chargeKm, setChargeKm] = useState(true);
  const [fuelCost, setFuelCost] = useState('');
  const [problem, setProblem] = useState('');

  const now = km === '' ? undefined : Number(km);
  const out = back ? booking.kmOut : null;
  const days = bookingDays(firstDay(booking), lastDay(booking));
  const over = out != null && now !== undefined && now >= out ? extraKm(out, now, days, rules) : { km: 0, price: 0 };
  const lessFuel = back && fuel !== null && booking.fuelOut != null && fuel < booking.fuelOut;

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (now !== undefined && (!Number.isInteger(now) || now < 0 || now > 2_000_000)) return setProblem(tx('Write the kilometers as a number, for example 45200.'));
    if (out != null && now !== undefined && now < out) return setProblem(fill(tx('The car left with {km} km. It cannot come back with less.'), { km: format.number(out) }));
    setProblem('');
    onDone({ km: now, fuel: fuel ?? undefined, chargeKm: over.price > 0 ? chargeKm : undefined, fuelCost: lessFuel && Number(fuelCost) > 0 ? Number(fuelCost) : undefined, depositReceived: waitsDeposit && gotDeposit ? true : undefined });
  };

  return (
    <form onSubmit={send} noValidate className="space-y-4 rounded-2xl border border-primary/40 bg-primary/5 p-4 sm:p-5">
      <h3 className="text-base font-semibold text-foreground">{tx(back ? 'The car is back: look at the dashboard' : 'Before the car leaves: look at the dashboard')}</h3>
      {missing.length > 0 && (
        <div className="rounded-xl bg-warning/10 p-3.5 text-sm text-foreground">
          <p className="font-medium">{tx('Not done yet:')}</p>
          <ul className="mt-1 list-disc ps-5">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
          <p className="mt-1 text-text-muted">{tx('You can continue and do it later.')}</p>
        </div>
      )}
      <label className="block text-sm font-medium text-foreground">
        {tx('Kilometers')}
        <input autoFocus value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, ''))} inputMode="numeric" dir="ltr" placeholder={out != null ? format.number(out) : '45200'} aria-invalid={!!problem} className="mt-1.5 h-12 w-full rounded-xl border border-border bg-surface px-4 text-lg font-semibold tabular text-foreground outline-none placeholder:font-normal placeholder:text-text-faint focus:border-primary aria-[invalid=true]:border-danger rtl:text-right" />
        {out != null && <span className="mt-1 block font-normal text-text-muted">{fill(tx('It left with {km} km.'), { km: format.number(out) })}</span>}
      </label>
      {problem && <p role="alert" className="text-sm font-medium text-danger">{problem}</p>}

      <div role="group" aria-label={tx('Fuel')}>
        <p className="mb-1.5 text-sm font-medium text-foreground">{tx('Fuel')}{back && booking.fuelOut != null && <span className="font-normal text-text-muted"> ({fill(tx('it left with: {fuel}'), { fuel: fuelWord(booking.fuelOut, tx) })})</span>}</p>
        <div className="grid grid-cols-5 gap-1.5">
          {FUEL_STEPS.map(([level, word]) => (
            <button key={level} type="button" aria-pressed={fuel === level} onClick={() => setFuel(fuel === level ? null : level)} className={cn('h-11 rounded-xl border text-sm font-semibold', fuel === level ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface text-foreground hover:border-primary/60')}>
              {tx(word)}
            </button>
          ))}
        </div>
      </div>

      {over.km > 0 && (
        <div className="rounded-xl bg-surface p-3.5 text-sm">
          <p className="text-foreground">{fill(tx('{n} km more than the limit of {limit} km per day.'), { n: format.number(over.km), limit: format.number(rules.kmPerDay) })}</p>
          {over.price > 0 && !can('payment.verify') && <p className="mt-2 font-semibold text-foreground">{fill(tx('{price} MAD go on the bill.'), { price: format.number(over.price) })}</p>}
          {over.price > 0 && can('payment.verify') && (
            <label className="mt-2 flex min-h-10 cursor-pointer items-center gap-2.5 font-semibold text-foreground">
              <input type="checkbox" checked={chargeKm} onChange={(e) => setChargeKm(e.target.checked)} className="h-5 w-5 accent-primary" />
              {fill(tx('Add {price} MAD to the bill'), { price: format.number(over.price) })}
            </label>
          )}
        </div>
      )}
      {lessFuel && (
        <label className="block rounded-xl bg-surface p-3.5 text-sm text-foreground">
          {tx('There is less fuel than before. What does it cost? (MAD, optional)')}
          <input value={fuelCost} onChange={(e) => setFuelCost(e.target.value)} type="number" min={1} inputMode="decimal" placeholder="200" className="mt-1.5 h-11 w-full rounded-xl border border-border bg-surface px-4 text-foreground outline-none focus:border-primary" />
        </label>
      )}

      {waitsDeposit && (
        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl bg-surface p-3.5 text-sm font-medium text-foreground">
          <input type="checkbox" checked={gotDeposit} onChange={(e) => setGotDeposit(e.target.checked)} className="h-5 w-5 shrink-0 accent-primary" />
          {fill(tx('I have the deposit: {n} MAD'), { n: format.number(booking.depositAmount) })}
        </label>
      )}

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>{tx('Back')}</Button>
        <Button type="submit" isLoading={busy}>{tx(back ? 'The car is back' : 'Give the car to the client')}</Button>
      </div>
    </form>
  );
}
