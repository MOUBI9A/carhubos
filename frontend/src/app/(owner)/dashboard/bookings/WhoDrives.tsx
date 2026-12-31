"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Camera, Pencil } from 'lucide-react';
import { Can } from '@/components/Can';
import { Button } from '@/components/ui/Button';
import { useFormatter } from '@/i18n/format';
import { useTx, type Tx } from '@/i18n/tx';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { FUEL_STEPS, fuelWord } from '@/lib/extras';
import { cn } from '@/lib/utils';
import { MethodPick } from './MethodPick';
import type { Booking } from './types';

type Saved = { licenceNumber: string | null; address: string | null; secondDriver: string | null; secondLicence: string | null; kmOut?: number | null; fuelOut?: number | null };
type Words = 'licenceNumber' | 'address' | 'secondDriver' | 'secondLicence';
const field = 'mt-1 h-11 w-full rounded-xl border border-border bg-surface px-3 text-base text-foreground outline-none focus:border-primary sm:text-sm';

const WORDS: [Words, string, string][] = [
  ['licenceNumber', 'Driving licence number', '12/345678'],
  ['address', 'Address of the client', ''],
  ['secondDriver', 'Name of the second driver', ''],
  ['secondLicence', 'Driving licence of the second driver', '12/345678'],
];
const two = (b: Booking) => !!b.secondDriver || !!b.extras?.some((e) => e.kind === 'SECOND_DRIVER');
const wordsOf = (b: Booking) => WORDS.filter(([key]) => two(b) || (key !== 'secondDriver' && key !== 'secondLicence'));
const written = (b: Booking): Record<Words, string> => ({ licenceNumber: b.customer.licenceNumber ?? '', address: b.customer.address ?? '', secondDriver: b.secondDriver ?? '', secondLicence: b.secondLicence ?? '' });
/** Before the car leaves, the kilometers, the fuel and the deposit are written here too: all three are on the contract. */
const stillHere = (b: Booking) => b.status === 'REQUESTED' || b.status === 'APPROVED';
const noDeposit = (b: Booking) => b.depositStatus === 'PENDING' && b.depositAmount <= 0;

/** The lines of the contract that are still empty, in words. */
export function emptyLines(b: Booking, tx: Tx): string[] {
  const now = written(b);
  return [
    ...wordsOf(b).filter(([key]) => !now[key]).map(([, label]) => tx(label)),
    ...(stillHere(b) && !(b.kmOut ?? b.car.mileage) ? [tx('Kilometers')] : []),
    ...(b.fuelOut == null ? [tx('Fuel')] : []),
    ...(noDeposit(b) ? [tx('Deposit')] : []),
  ];
}

/** What is printed on the contract besides the days and the price. An empty line stays a line to fill in by hand on the paper. */
export function WhoDrives({ booking, writing, onWriting, onSaved }: { booking: Booking; writing: boolean; onWriting: (open: boolean) => void; onSaved: (part: Partial<Booking>) => void }) {
  const tx = useTx();
  const format = useFormatter();
  // This part can be folded in the middle of the writing: then nothing is being written any more.
  useEffect(() => () => onWriting(false), [onWriting]);

  if (writing) return <Form booking={booking} onSaved={onSaved} onClose={() => onWriting(false)} />;

  const now = written(booking);
  const known: [string, string][] = [
    ...wordsOf(booking).filter(([key]) => now[key]).map(([key, label]): [string, string] => [label, now[key]]),
    // Later they are shown at the top of the window, with the kilometers of the return.
    ...(stillHere(booking) && booking.kmOut != null ? [['Kilometers', format.number(booking.kmOut)] as [string, string]] : []),
    ...(stillHere(booking) && booking.fuelOut != null ? [['Fuel', fuelWord(booking.fuelOut, tx)] as [string, string]] : []),
  ];
  const empty = emptyLines(booking, tx);
  return (
    <div className="text-sm">
      {known.length > 0 && (
        <dl className="space-y-1">
          {known.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-text-muted">{tx(label)}</dt>
              <dd dir="auto" className="min-w-0 break-words text-end text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <button type="button" onClick={() => onWriting(true)} className="flex min-h-10 items-center gap-1.5 text-start font-semibold text-primary hover:underline">
        <Pencil className="h-4 w-4 shrink-0" />
        {tx(empty.length === 0 ? 'Change' : 'Fill in the contract')}
      </button>
      {empty.length > 0 && <p className="mb-1 text-text-muted">{tx('Still empty:')} {empty.join(tx(',') + ' ')}</p>}
      <Can right="customer.manage">
        <Link href={`/dashboard/customers/${booking.customer.id}#papers`} className="flex min-h-10 items-center gap-1.5 font-semibold text-primary hover:underline">
          <Camera className="h-4 w-4 shrink-0" />
          {tx('Photos of the licence and the ID card')}
        </Link>
      </Can>
    </div>
  );
}

function Form({ booking, onSaved, onClose }: { booking: Booking; onSaved: (part: Partial<Booking>) => void; onClose: () => void }) {
  const tx = useTx();
  const { can } = useAuth();
  const { showToast } = useToast();
  const [form, setForm] = useState(() => written(booking));
  const [km, setKm] = useState(() => String((booking.kmOut ?? booking.car.mileage) || ''));
  const [fuel, setFuel] = useState<number | null>(booking.fuelOut ?? null);
  const [deposit, setDeposit] = useState('');
  const [method, setMethod] = useState(booking.depositMethod || 'CASH');
  const [busy, setBusy] = useState(false);
  const words = wordsOf(booking);
  const here = stillHere(booking);
  const asksDeposit = noDeposit(booking) && booking.status !== 'COMPLETED' && can('deposit.manage');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const guarantee = asksDeposit && Number(deposit) > 0 ? (await api.post<Partial<Booking>>(`/bookings/${booking.id}/deposit`, { amount: Number(deposit), method })).data : null;
      const { data } = await api.patch<Saved>(`/contracts/booking/${booking.id}/who-drives`, {
        ...Object.fromEntries(words.map(([key]) => [key, form[key].trim()])),
        ...(here && km ? { km: Number(km) } : {}),
        ...(here && fuel !== null ? { fuel } : {}),
      });
      onClose();
      onSaved({
        customer: { ...booking.customer, licenceNumber: data.licenceNumber, address: data.address },
        secondDriver: data.secondDriver,
        secondLicence: data.secondLicence,
        ...(here ? { kmOut: data.kmOut, fuelOut: data.fuelOut } : {}),
        ...(guarantee ? { depositAmount: Number(guarantee.depositAmount), depositMethod: guarantee.depositMethod } : {}),
      });
      showToast('success', 'Details saved', 'It is on the contract now.');
    } catch {
      showToast('danger', 'Not saved', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4 rounded-xl bg-surface-raised p-4">
      {words.map(([key, label, example], i) => (
        <label key={key} className="block text-sm text-text-muted">
          {tx(label)}
          <input autoFocus={i === 0} value={form[key]} placeholder={example} maxLength={key === 'address' ? 200 : key === 'secondDriver' ? 120 : 40} autoComplete="off" onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={field} />
        </label>
      ))}
      {here && (
        <>
          <label className="block text-sm text-text-muted">
            {tx('Kilometers now')}
            <input value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, '').slice(0, 7))} inputMode="numeric" dir="ltr" placeholder="45200" className={`${field} rtl:text-right`} />
          </label>
          <div role="group" aria-label={tx('Fuel')}>
            <p className="mb-1 text-sm text-text-muted">{tx('Fuel now')}</p>
            <div className="grid grid-cols-5 gap-1.5">
              {FUEL_STEPS.map(([level, word]) => (
                <button key={level} type="button" aria-pressed={fuel === level} onClick={() => setFuel(level)} className={cn('h-11 rounded-xl border text-sm font-semibold', fuel === level ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface text-foreground hover:border-primary/60')}>
                  {tx(word)}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {asksDeposit && (
        <div className="space-y-2">
          <label className="block text-sm text-text-muted">
            {tx('Deposit in dirhams (you can leave it empty)')}
            <input type="number" min={0} inputMode="numeric" placeholder="5000" value={deposit} onChange={(e) => setDeposit(e.target.value)} className={field} />
          </label>
          {Number(deposit) > 0 && <MethodPick value={method} onChange={setMethod} />}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{tx('Back')}</Button>
        <Button type="submit" isLoading={busy}>{tx('Save')}</Button>
      </div>
    </form>
  );
}
