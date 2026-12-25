"use client";

import { todayIso } from '@/components/booking/availability';
import { useCallback, useEffect, useState } from 'react';
import { useFormatter } from '@/i18n/format';
import { Check, Copy, MessageCircle, Phone, Plus, Trash2 } from 'lucide-react';
import { Can } from '@/components/Can';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { hasIdNumber } from '@/lib/id-number';
import { fill, telLink, whatsappLink } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { PAPER, word } from '@/lib/words';
import { cn } from '@/lib/utils';
import type { FleetCar } from '../fleet/types';

interface Driver {
  id: string;
  startDate: string;
  endDate: string;
  customer: { id: string; firstName: string; lastName: string; phone: string; identityType: string; identityNumber: string };
}
interface Fine {
  id: string;
  happenedAt: string;
  kind: string;
  place: string | null;
  number: string | null;
  amount: number;
  status: 'NEW' | 'CHARGED' | 'DONE';
  car: { id: string; brand: string; model: string; licensePlate: string; imageUrl: string | null };
  booking: Driver | null;
}

const KINDS: [string, string][] = [['SPEED', 'Speed'], ['PARKING', 'Parking'], ['RED_LIGHT', 'Red light'], ['OTHER', 'Other']];
const KIND_WORD = Object.fromEntries(KINDS);
const input = 'mt-1.5 h-12 w-full rounded-xl border border-hairline bg-surface px-4 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';
const EMPTY = { carId: '', day: '', hour: '12:00', kind: 'SPEED', amount: '', place: '', number: '' };

/** A fine came by post: write the car, the day and the hour, and see who was driving. */
export default function FinesPage() {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const { showToast } = useToast();
  const [fines, setFines] = useState<Fine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [cars, setCars] = useState<FleetCar[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [drivers, setDrivers] = useState<Driver[] | null>(null);
  const [driver, setDriver] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [list, fleet] = await Promise.all([api.get<Fine[]>('/fines'), api.get<FleetCar[]>('/cars')]);
      setFines(list.data);
      setCars(fleet.data);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const at = form.day && form.hour ? `${form.day}T${form.hour}` : '';
  // The answer appears while the person is still writing: who had this car?
  useEffect(() => {
    setDrivers(null);
    setDriver('');
    if (!open || !form.carId || !at) return;
    let live = true;
    const wait = setTimeout(() => {
      api
        .get<Driver[]>('/fines/who', { params: { carId: form.carId, at } })
        .then(({ data }) => {
          if (!live) return;
          setDrivers(data);
          if (data.length === 1) setDriver(data[0].id);
        })
        .catch(() => live && setDrivers([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [open, form.carId, at]);

  const name = (d: Driver) => `${d.customer.firstName} ${d.customer.lastName}`;
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Casablanca' });
  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.carId || !at || !(Number(form.amount) > 0)) {
      showToast('danger', tx('Something is missing'), tx('Choose the car, the day, the hour and the amount.'));
      return;
    }
    setBusy('save');
    try {
      await api.post('/fines', { carId: form.carId, at, kind: form.kind, amount: Number(form.amount), place: form.place.trim() || undefined, number: form.number.trim() || undefined, bookingId: driver || undefined });
      showToast('success', tx('Fine saved'), driver ? tx('Now you can put it on the bill of the client.') : tx('Nobody had the car at this moment.'));
      setOpen(false);
      setForm(EMPTY);
      load();
    } catch {
      showToast('danger', tx('The fine was not saved'), tx('Check the details and try again.'));
    } finally {
      setBusy(null);
    }
  };

  const act = async (fine: Fine, work: () => Promise<{ data: Fine[] }>, done: string) => {
    setBusy(fine.id);
    try {
      const { data } = await work();
      setFines(data);
      showToast('success', tx(done), fine.booking ? name(fine.booking) : `${fine.car.brand} ${fine.car.model}`);
    } catch {
      showToast('danger', tx('Not changed'), tx('Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const copyDriver = async (fine: Fine) => {
    const c = fine.booking!.customer;
    const lines = [name(fine.booking!), hasIdNumber(c) ? `${tx(word(PAPER, c.identityType))} ${c.identityNumber}` : '', c.phone, `${fine.car.brand} ${fine.car.model} ${fine.car.licensePlate}`, when(fine.happenedAt), fine.number ?? ''];
    try {
      await navigator.clipboard.writeText(lines.filter(Boolean).join('\n'));
      showToast('success', tx('Copied'), tx('Paste it in the paper for the police.'));
    } catch {
      showToast('danger', tx('Not copied'), lines.filter(Boolean).join(', '));
    }
  };

  const waiting = fines?.filter((f) => f.status === 'NEW') ?? [];
  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{tx('Traffic fines')}</h1>
          <p className="mt-1.5 text-sm text-text-muted">{tx('Write the car, the day and the hour. CarHub finds who was driving.')}</p>
        </div>
        <Can right="booking.manage"><Button size="lg" onClick={() => setOpen(true)}><Plus className="h-5 w-5" />{tx('Add a fine')}</Button></Can>
      </header>

      {failed ? (
        <Card className="py-14 text-center"><p className="font-semibold">{tx('This page could not load')}</p><Button variant="outline" className="mt-4" onClick={load}>{tx('Try again')}</Button></Card>
      ) : !fines ? (
        <div className="space-y-4" aria-busy><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-40 rounded-2xl" /></div>
      ) : fines.length === 0 ? (
        <Card className="py-14 text-center">
          <p className="text-lg font-semibold">{tx('No fines')}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-text-muted">{tx('When a fine comes by post, add it here. You see at once which client had the car.')}</p>
        </Card>
      ) : (
        <>
          {waiting.length > 0 && <p className="text-sm font-medium text-foreground">{fill(tx('To do: {n}'), { n: waiting.length })}, {format.number(waiting.reduce((s, f) => s + Number(f.amount), 0))} MAD</p>}
          <ul className="grid gap-4 xl:grid-cols-2">
            {fines.map((f) => {
              const chat = f.booking && whatsappLink(f.booking.customer.phone, fill(tx('Hello {name}, we received a traffic fine for the {car} on {date}: {price} MAD. You had the car at this moment.'), { name: f.booking.customer.firstName, car: `${f.car.brand} ${f.car.model}`, date: when(f.happenedAt), price: format.number(Number(f.amount)) }));
              return (
                <li key={f.id}>
                  <Card className="flex h-full flex-col gap-4">
                    <div className="flex items-start gap-4">
                      <CarPhoto src={f.car.imageUrl} alt="" className="w-24 shrink-0" rounded="rounded-xl" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-foreground">{f.car.brand} {f.car.model} <span className="whitespace-nowrap font-normal text-text-muted">{f.car.licensePlate}</span></p>
                        <p className="mt-0.5 text-sm text-text-muted">{tx(KIND_WORD[f.kind] ?? 'Other')}{f.place && `, ${f.place}`}</p>
                        <p className="text-sm text-text-muted">{when(f.happenedAt)}</p>
                      </div>
                      <div className="shrink-0 text-end">
                        <p className="text-lg font-semibold text-foreground">{format.number(Number(f.amount))} MAD</p>
                        <p className={cn('text-sm font-medium', f.status === 'NEW' ? 'text-warning' : 'text-success')}>{tx(f.status === 'NEW' ? 'To do' : f.status === 'CHARGED' ? 'On the bill' : 'Settled')}</p>
                      </div>
                    </div>
                    {f.booking ? (
                      <div className="flex items-center gap-3 rounded-2xl bg-surface-raised p-3.5">
                        <Avatar name={name(f.booking)} size={40} />
                        <div className="min-w-0 flex-1">
                          <p dir="auto" className="truncate font-semibold text-foreground">{name(f.booking)}</p>
                          <p className="text-sm text-text-muted">{dates.medium(f.booking.startDate)} – {dates.medium(f.booking.endDate)}</p>
                        </div>
                        <a href={telLink(f.booking.customer.phone)} aria-label={`${tx('Call')} ${name(f.booking)}`} className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface hover:border-primary/60"><Phone className="h-4 w-4" /></a>
                        {chat && <a href={chat} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${name(f.booking)}`} className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface hover:border-primary/60"><MessageCircle className="h-4 w-4" /></a>}
                      </div>
                    ) : (
                      <p className="rounded-2xl bg-surface-raised p-3.5 text-sm text-text-muted">{tx('Nobody had the car at this moment. The agency pays.')}</p>
                    )}
                    <Can right="booking.manage">
                      <div className="mt-auto flex flex-wrap gap-2">
                        {f.status === 'NEW' && f.booking && <Button size="sm" isLoading={busy === f.id} onClick={() => act(f, () => api.post(`/fines/${f.id}/charge`), 'On the bill of the client')}>{tx('Put it on the bill')}</Button>}
                        {f.booking && <Button size="sm" variant="outline" onClick={() => copyDriver(f)}><Copy className="h-4 w-4" />{tx('Copy the driver')}</Button>}
                        {f.status !== 'DONE' && <Button size="sm" variant="ghost" disabled={busy === f.id} onClick={() => act(f, () => api.patch(`/fines/${f.id}`, { status: 'DONE' }), 'Settled')}><Check className="h-4 w-4" />{tx('Settled')}</Button>}
                        {f.status === 'NEW' && <Button size="sm" variant="ghost" disabled={busy === f.id} onClick={() => act(f, () => api.delete(`/fines/${f.id}`), 'Fine deleted')} aria-label={`${tx('Delete')}: ${f.car.licensePlate}`}><Trash2 className="h-4 w-4" /></Button>}
                      </div>
                    </Can>
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <Modal isOpen={open} onClose={() => setOpen(false)} title={tx('Add a fine')} description={tx('Everything is on the paper you received.')} size="lg">
        <form onSubmit={save} noValidate className="space-y-5">
          <label className="block text-sm font-medium">
            {tx('Which car?')}
            <select value={form.carId} onChange={set('carId')} className={input}>
              <option value="">{tx('Choose a car')}</option>
              {cars.map((c) => <option key={c.id} value={c.id}>{c.licensePlate}, {c.brand} {c.model}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label className="text-sm font-medium">{tx('Day of the fine')}<input type="date" value={form.day} max={todayIso()} onChange={set('day')} className={input} /></label>
            <label className="text-sm font-medium">{tx('Hour')}<input type="time" value={form.hour} onChange={set('hour')} className={input} /></label>
          </div>
          <div aria-live="polite">
            {drivers && drivers.length === 0 && <p className="rounded-2xl bg-surface-raised p-4 text-sm text-text-muted">{tx('Nobody had the car at this moment.')}</p>}
            {drivers && drivers.length > 0 && (
              <div role="radiogroup" aria-label={tx('Who had the car?')} className="space-y-2">
                <p className="text-sm font-medium">{tx(drivers.length === 1 ? 'This client had the car' : 'Two clients had the car on this day. Who was it?')}</p>
                {drivers.map((d) => (
                  <button key={d.id} type="button" role="radio" aria-checked={driver === d.id} onClick={() => setDriver(d.id)} className={cn('flex w-full items-center gap-3 rounded-2xl border p-3.5 text-start', driver === d.id ? 'border-primary bg-primary/5' : 'border-hairline')}>
                    <Avatar name={name(d)} size={40} />
                    <span className="min-w-0 flex-1"><span dir="auto" className="block truncate font-semibold">{name(d)}</span><span className="block text-sm text-text-muted">{dates.medium(d.startDate)} – {dates.medium(d.endDate)}</span></span>
                    {driver === d.id && <Check className="h-5 w-5 text-primary" />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label className="text-sm font-medium">{tx('What for?')}<select value={form.kind} onChange={set('kind')} className={input}>{KINDS.map(([v, w]) => <option key={v} value={v}>{tx(w)}</option>)}</select></label>
            <label className="text-sm font-medium">{tx('Amount (MAD)')}<input type="number" min={1} inputMode="decimal" value={form.amount} onChange={set('amount')} placeholder="300" className={input} /></label>
            <label className="text-sm font-medium">{tx('Place (optional)')}<input value={form.place} onChange={set('place')} maxLength={120} className={input} /></label>
            <label className="text-sm font-medium">{tx('Number on the paper (optional)')}<input value={form.number} onChange={set('number')} maxLength={60} dir="ltr" className={cn(input, 'rtl:text-right')} /></label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Button type="button" variant="outline" size="lg" onClick={() => setOpen(false)}>{tx('Cancel')}</Button>
            <Button type="submit" size="lg" isLoading={busy === 'save'}>{tx('Save the fine')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
