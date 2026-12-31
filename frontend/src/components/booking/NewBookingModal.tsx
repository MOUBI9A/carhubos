"use client";

import { rawMessage } from '@/lib/server-says';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFormatter } from '@/i18n/format';
import { Check, Clock, Loader2, Search, UserPlus } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Combobox } from '@/components/ui/Combobox';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { useToast } from '@/lib/contexts/ToastContext';
import { useCustomerRisk } from '@/app/(owner)/dashboard/useCustomerRisk';
import { RiskAssessmentPanel } from '@/app/(owner)/dashboard/components/RiskAssessmentPanel';
import type { FleetCar } from '@/app/(owner)/dashboard/fleet/types';
import type { Booking, BookingCustomer } from '@/app/(owner)/dashboard/bookings/types';
import { LockNotice } from '@/components/LockNotice';
import { useCarLock } from '@/lib/useCarLock';
import { ReadIdButton } from '@/components/ReadIdButton';
import { countryCode } from '@/lib/mrz';
import { counted } from '@/i18n/count';
import { useTx } from '@/i18n/tx';
import { useClientSearch } from './useClientSearch';
import api from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/contexts/AuthContext';
import { EXTRA_WORD } from '@/lib/extras';
import { lessOff, WHY, type Benefit } from '@/lib/care';
import { extraPrice, OFFERED, quote, type ExtraKind } from '@/lib/price';
import { fill } from '@/lib/site';
import { usePrices } from '@/lib/usePrices';
import { addDays, bookingDays, isCarFree, todayIso } from './availability';
import { PlaceAndHour } from './PlaceAndHour';
import { bookingErrorText } from './booking-errors';

const field =
  'h-12 w-full rounded-xl border border-border bg-surface px-4 text-sm text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

/** The server answers in technical English; say it in the reader's words. */
export { bookingErrorText } from './booking-errors';

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 flex items-center gap-2.5 text-base font-semibold text-foreground">
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
            done ? 'bg-success/15 text-success' : 'bg-primary/10 text-primary',
          )}
        >
          {done ? <Check className="h-4 w-4" /> : n}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Who, when, which car, deposit. Only cars that are free on the chosen days are offered. */
export function NewBookingModal({
  isOpen,
  onClose,
  onCreated,
  initial,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (bookingId: string) => void;
  /** `person`: somebody who is maybe not a client yet, for example from the waiting list. */
  initial?: { carId?: string; startDate?: string; endDate?: string; newClient?: boolean; client?: BookingCustomer; person?: { name: string; phone: string } };
}) {
  const tx = useTx();
  const format = useFormatter();
  const { showToast } = useToast();

  const [cars, setCars] = useState<FleetCar[] | null>(null);
  const { clients, find: findClient, keep: keepClient } = useClientSearch(isOpen);
  const [busy, setBusy] = useState<Booking[] | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [carId, setCarId] = useState('');
  const [carQuery, setCarQuery] = useState('');
  const [deposit, setDeposit] = useState('');
  const [depositMethod, setDepositMethod] = useState('CASH');
  const [reason, setReason] = useState('');
  const [extras, setExtras] = useState<ExtraKind[]>([]);
  // Where and at what hour the car is given. Empty = at the agency, no fixed hour.
  const [givePlace, setGivePlace] = useState('');
  const [giveTime, setGiveTime] = useState('');
  const [quickExtra, setQuickExtra] = useState<ExtraKind | null>(null);
  /** null = the normal price; text = a price agreed with the client. */
  const [special, setSpecial] = useState<string | null>(null);
  const { can } = useAuth();
  const rules = usePrices(isOpen);
  const [benefit, setBenefit] = useState<Benefit | null>(null);
  useEffect(() => {
    setBenefit(null);
    if (!isOpen || !customerId) return;
    let here = true;
    api.get<Benefit>(`/care/benefits/${customerId}`).then((r) => here && setBenefit(r.data), () => {});
    return () => {
      here = false;
    };
  }, [isOpen, customerId]);
  const [adding, setAdding] = useState(false);
  const [person, setPerson] = useState({ firstName: '', lastName: '', phone: '', identityNumber: '' });
  // What the camera read from a passport or an identity card (components/ReadIdButton).
  const [readKind, setReadKind] = useState<'CIN' | 'PASSPORT' | null>(null);
  const [readNationality, setReadNationality] = useState<string | null>(null);
  const [saving, setSaving] = useState<'client' | 'booking' | 'list' | null>(null);

  const personName = initial?.person?.name;
  const personPhone = initial?.person?.phone;
  const risk = useCustomerRisk(isOpen && customerId ? customerId : null);

  useEffect(() => {
    if (!isOpen) return;
    const first = initial?.startDate && initial.startDate >= todayIso() ? initial.startDate : todayIso();
    setStart(first);
    setEnd(initial?.endDate && initial.endDate > first ? initial.endDate : addDays(first, 3));
    setCarId(initial?.carId ?? '');
    setCarQuery('');
    if (initial?.client) keepClient(initial.client);
    setCustomerId(initial?.client?.id ?? '');
    setDeposit('');
    setDepositMethod('CASH');
    setReason('');
    setExtras([]);
    setGivePlace('');
    setGiveTime('');
    setQuickExtra(null);
    setSpecial(null);
    setAdding(!!initial?.newClient);
    setPerson({ firstName: '', lastName: '', phone: '', identityNumber: '' });
    let live = true;
    if (personPhone) {
      // Known by the phone number? Then this client. If not, the name and the phone are written already.
      const [firstName, ...rest] = (personName ?? '').trim().split(/\s+/);
      const digits = (v: string) => v.replace(/\D/g, '').slice(-9);
      api
        .get<{ items: BookingCustomer[] }>('/customers', { params: { page: 1, limit: 5, search: personPhone } })
        .then(({ data }) => data.items.find((c) => digits(c.phone ?? '') === digits(personPhone)), () => undefined)
        .then((known) => {
          if (!live) return;
          if (known) {
            keepClient(known);
            setCustomerId(known.id);
          } else {
            setPerson({ firstName, lastName: rest.join(' '), phone: personPhone, identityNumber: '' });
            setAdding(true);
          }
        });
    }
    api
      .get<FleetCar[]>('/cars')
      .then((c) => live && setCars(c.data))
      .catch(() => live && showToast('danger', tx('Connection problem'), tx('Please try again.')));
    return () => {
      live = false;
    };
  }, [isOpen, initial?.carId, initial?.startDate, initial?.endDate, initial?.newClient, personName, personPhone, keepClient, showToast, tx]);

  const datesOk = !!start && !!end && end > start;

  // Which cars are taken on the chosen days?
  useEffect(() => {
    if (!isOpen || !datesOk) return;
    let live = true;
    setBusy(null);
    api
      .get<Booking[]>('/bookings', { params: { from: `${start}T00:00:00.000Z`, to: `${end}T23:59:59.999Z` } })
      .then((r) => live && setBusy(r.data))
      .catch(() => live && setBusy([]));
    return () => {
      live = false;
    };
  }, [isOpen, datesOk, start, end]);

  const days = datesOk ? bookingDays(start, end) : 0;
  const offers = useMemo(() => {
    if (!cars || !busy) return null;
    const q = carQuery.trim().toLowerCase();
    return cars
      .filter((c) => c.status !== 'OUT_OF_SERVICE' && isCarFree(c.id, start, end, busy))
      .filter((c) => !q || `${c.brand} ${c.model} ${c.licensePlate}`.toLowerCase().includes(q))
      .map((c) => ({
        car: c,
        expired: c.documents?.some((d) => d.isMandatory && (d.status === 'EXPIRED' || new Date(d.expiryDate) < new Date())) ?? false,
      }))
      .sort((a, b) => Number(a.expired) - Number(b.expired) || a.car.pricePerDay - b.car.pricePerDay);
  }, [cars, busy, carQuery, start, end]);

  // A car that is no longer free on the new dates cannot stay chosen.
  useEffect(() => {
    if (carId && busy && !isCarFree(carId, start, end, busy)) setCarId('');
  }, [carId, busy, start, end]);

  // The chosen car is yours until you save or leave.
  const lock = useCarLock('booking', isOpen && carId ? carId : null);

  const car = cars?.find((c) => c.id === carId);
  const price = car && datesOk ? quote(Number(car.pricePerDay), start, end, rules) : null;
  /** What this client pays: a loyal client or a gift costs less. */
  const mine = price ? lessOff(price.total, benefit?.percent ?? 0) : 0;
  const offered = OFFERED.flatMap((kind) => {
    const e = rules.extras[kind];
    return e ? [{ kind, ...e, total: extraPrice(e, Math.max(days, 1)) }] : [];
  });
  const agreed = special !== null && Number(special) > 0 ? Number(special) : null;
  const total = (agreed ?? mine) + offered.filter((e) => extras.includes(e.kind)).reduce((sum, e) => sum + e.total, 0);
  const blocked = !!risk.data?.blocked;
  const ready = !!customerId && datesOk && !!car && !lock.by && (!blocked || !!reason.trim());

  const addClient = useCallback(async () => {
    const values = Object.fromEntries(Object.entries(person).map(([k, v]) => [k, v.trim()])) as typeof person;
    if (Object.values(values).some((v) => !v)) {
      showToast('danger', tx('Something is missing'), tx('Fill in the name, the phone and the ID number.'));
      return;
    }
    setSaving('client');
    try {
      const { data } = await api.post<BookingCustomer>('/customers', { ...values, identityNumber: values.identityNumber.toUpperCase(), identityType: readKind ?? 'CIN', ...(readNationality ? { nationality: readNationality } : {}) });
      keepClient(data);
      setCustomerId(data.id);
      setAdding(false);
      showToast('success', tx('Client added'), `${data.firstName} ${data.lastName}`);
    } catch (err: any) {
      showToast(
        'danger',
        tx('The client was not added'),
        err?.response?.status === 409 ? tx('This client is already in your list.') : tx('Check the details and try again.'),
      );
    } finally {
      setSaving(null);
    }
  }, [person, showToast, tx, keepClient, readKind, readNationality]);

  const putOnList = async () => {
    const client = clients.find((c) => c.id === customerId);
    if (!client) return;
    setSaving('list');
    try {
      await api.post('/refusal-logs', { customerName: `${client.firstName} ${client.lastName}`, customerPhone: client.phone, requestedCarType: 'ANY', requestedStartDate: start, requestedEndDate: end });
      showToast('success', tx('The client is on your waiting list.'), tx('CarHub tells you when a car is free.'));
      onClose();
    } catch {
      showToast('danger', tx('Not saved'), tx('Please try again.'));
    } finally {
      setSaving(null);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || !car) {
      showToast('danger', tx('Something is missing'), tx('Choose a client, the dates and a car.'));
      return;
    }
    setSaving('booking');
    try {
      const amount = Number(deposit);
      const { data } = await api.post<{ id: string }>('/bookings', {
        customerId,
        carId: car.id,
        startDate: start,
        endDate: end,
        ...(amount > 0 ? { depositAmount: amount, depositMethod } : {}),
        ...(blocked ? { overrideReason: reason.trim() } : {}),
        ...(agreed !== null ? { price: agreed } : {}),
        ...(extras.length ? { extras } : {}),
        ...(givePlace.trim() ? { givePlace: givePlace.trim() } : {}),
        ...(giveTime ? { giveTime } : {}),
      });
      showToast('success', tx('Booking saved'), tx('The next step is on the screen.'));
      onCreated(data.id);
      onClose();
    } catch (err: any) {
      showToast('danger', tx('The booking was not saved'), bookingErrorText(rawMessage(err), tx));
    } finally {
      setSaving(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={tx('New booking')} description={tx('Four short steps')} size="xl">
      <form onSubmit={save} className="space-y-8">
        <Step n={1} title={tx('Who is the client?')} done={!!customerId}>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Combobox
              className="flex-1"
              options={clients.map((c) => ({ id: c.id, label: `${c.firstName} ${c.lastName}`, sublabel: c.phone }))}
              onQuery={findClient}
              value={customerId}
              onChange={(id) => {
                const chosen = clients.find((c) => c.id === id);
                if (chosen) keepClient(chosen);
                setCustomerId(id);
                setAdding(false);
              }}
              placeholder={tx('Choose a client')}
              emptyText={tx('No matching client')}
            />
            <Button type="button" variant="outline" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
              <UserPlus className="h-4 w-4" />
              {tx('New client')}
            </Button>
          </div>
          {adding && (
            <div className="mt-3 grid gap-3 rounded-2xl bg-surface-raised p-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <ReadIdButton
                  onNumber={(identityNumber) => setPerson((p) => ({ ...p, identityNumber }))}
                  onName={(firstName, lastName) => setPerson((p) => ({ ...p, firstName: firstName || p.firstName, lastName: lastName || p.lastName }))}
                  onRead={(doc) => {
                    setPerson((p) => ({ ...p, identityNumber: doc.number }));
                    setReadKind(doc.kind);
                    setReadNationality(countryCode(doc.nationality));
                  }}
                />
              </div>
              {([
                ['firstName', 'First name'],
                ['lastName', 'Last name'],
                ['phone', 'Phone'],
                ['identityNumber', 'ID card or passport number'],
              ] as const).map(([key, label]) => (
                <label key={key} className="block text-sm text-text-muted">
                  {tx(label)}
                  <input
                    value={person[key]}
                    type={key === 'phone' ? 'tel' : 'text'}
                    dir={key === 'phone' ? 'ltr' : undefined}
                    onChange={(e) => setPerson((p) => ({ ...p, [key]: e.target.value }))}
                    className={cn(field, 'mt-1')}
                  />
                </label>
              ))}
              <Button type="button" className="sm:col-span-2" onClick={addClient} isLoading={saving === 'client'}>
                {tx('Save the client')}
              </Button>
            </div>
          )}
          {customerId && (
            <div className="mt-3">
              <RiskAssessmentPanel
                assessment={risk.data}
                isLoading={risk.isPending}
                isError={risk.isError}
                mayDecide={can('payment.verify')}
                overrideReason={reason}
                onOverrideChange={setReason}
              />
            </div>
          )}
        </Step>

        <Step n={2} title={tx('Which days?')} done={datesOk}>
          <div className="grid grid-cols-2 items-end gap-3">
            <label className="block text-sm text-text-muted">
              {tx('The car leaves on')}
              <input
                type="date"
                required
                min={todayIso()}
                value={start}
                onChange={(e) => {
                  const v = e.target.value;
                  setStart(v);
                  if (v && (!end || end <= v)) setEnd(addDays(v, Math.max(days, 1)));
                }}
                className={cn(field, 'mt-1')}
              />
            </label>
            <label className="block text-sm text-text-muted">
              {tx('The car comes back on')}
              <input
                type="date"
                required
                min={start ? addDays(start, 1) : todayIso()}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                className={cn(field, 'mt-1')}
              />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {[1, 3, 7, 14, 30].map((n) => (
              <button
                key={n}
                type="button"
                disabled={!start}
                aria-pressed={days === n}
                onClick={() => setEnd(addDays(start, n))}
                className={cn(
                  'h-10 rounded-lg border px-3.5 text-sm font-medium transition-colors',
                  days === n ? 'border-primary bg-primary/10 text-primary' : 'border-border text-text-muted hover:text-foreground',
                )}
              >
                {counted(n, tx(n === 1 ? 'day' : 'days'))}
              </button>
            ))}
          </div>
          <div className="mt-5 border-t border-hairline pt-4">
            <PlaceAndHour
              what="Where and when do you give the car?"
              hint="You can leave it empty: the client then comes to the agency."
              place={givePlace}
              time={giveTime}
              onPlace={setGivePlace}
              onTime={setGiveTime}
              onQuick={(kind) => {
                // The agency has a price for this: it goes on the bill, and the person sees it.
                if (!rules.extras[kind] || extras.includes(kind)) return;
                setExtras((list) => [...list, kind]);
                setQuickExtra(kind);
              }}
            />
            {quickExtra && extras.includes(quickExtra) && rules.extras[quickExtra] && (
              <p role="status" className="mt-2 text-sm text-text-muted">
                {tx(EXTRA_WORD[quickExtra])}: {format.number(rules.extras[quickExtra]!.price)} {tx('MAD')} {tx('added to the price. You can take it off in step 4.')}
              </p>
            )}
          </div>
        </Step>

        <Step n={3} title={tx('Which car?')} done={!!car && !lock.by}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-text-muted">
              {offers ? counted(offers.length, tx(offers.length === 1 ? 'car is free on these days' : 'cars are free on these days')) : tx('Looking for free cars…')}
            </p>
            <label className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint" />
              <input
                value={carQuery}
                onChange={(e) => setCarQuery(e.target.value)}
                placeholder={tx('Search a car')}
                aria-label={tx('Search a car')}
                className={cn(field, 'h-10 ps-9')}
              />
            </label>
          </div>
          {lock.by && (
            <div className="mb-3">
              <LockNotice by={lock.by} kind="booking" />
            </div>
          )}
          {!offers ? (
            <div className="flex h-32 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : offers.length === 0 ? (
            <div className="rounded-2xl bg-surface-raised p-6 text-center text-sm text-text-muted">
              <p>{tx('No car is free on these days. Try other dates.')}</p>
              {customerId && !carQuery && can('customer.manage') && (
                <Button type="button" variant="outline" className="mt-4" onClick={putOnList} isLoading={saving === 'list'}>
                  <Clock className="h-4 w-4" />{tx('Put the client on the waiting list')}
                </Button>
              )}
            </div>
          ) : (
            <div role="radiogroup" aria-label={tx('Which car?')} className="grid max-h-80 grid-cols-2 gap-3 overflow-y-auto p-0.5 md:grid-cols-3">
              {offers.map(({ car: c, expired }) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={carId === c.id}
                  disabled={expired}
                  onClick={() => setCarId(c.id)}
                  className={cn(
                    'overflow-hidden rounded-xl border text-start transition-colors disabled:opacity-55',
                    carId === c.id ? 'border-primary ring-2 ring-primary' : 'border-hairline hover:border-primary/50',
                  )}
                >
                  <CarPhoto src={c.imageUrl} alt="" rounded="rounded-none" />
                  <span className="block p-3">
                    <span dir="auto" className="block truncate text-sm font-semibold text-foreground">
                      {c.brand} {c.model}
                    </span>
                    <span className="mt-0.5 block text-xs text-text-muted">
                      {expired ? tx('Papers expired') : `${format.number(c.pricePerDay)} ${tx('MAD')} ${tx('per day')}`}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </Step>

        <Step n={4} title={tx(offered.length ? 'Extras and deposit' : 'Deposit')} done={Number(deposit) > 0 || extras.length > 0}>
          {offered.length > 0 && (
            <div role="group" aria-label={tx('Extras')} className="mb-4 grid gap-2 sm:grid-cols-2">
              {offered.map((e) => (
                <label key={e.kind} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-4 py-2 text-sm has-checked:border-primary has-checked:bg-primary/5">
                  <input type="checkbox" checked={extras.includes(e.kind)} onChange={() => setExtras((list) => (list.includes(e.kind) ? list.filter((k) => k !== e.kind) : [...list, e.kind]))} className="h-5 w-5 accent-primary" />
                  <span className="min-w-0 flex-1 font-medium text-foreground">{tx(EXTRA_WORD[e.kind])}</span>
                  <span className="shrink-0 text-text-muted">{format.number(e.price)} {tx('MAD')}{e.per === 'DAY' && ` ${tx('per day')}`}</span>
                </label>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-text-muted">
              {tx('Deposit in dirhams (you can leave it empty)')}
              <input
                type="number"
                min="0"
                step="100"
                inputMode="numeric"
                placeholder="5000"
                value={deposit}
                onChange={(e) => setDeposit(e.target.value)}
                className={cn(field, 'mt-1')}
              />
            </label>
            <label className="block text-sm text-text-muted">
              {tx('How is it paid?')}
              <select value={depositMethod} onChange={(e) => setDepositMethod(e.target.value)} className={cn(field, 'mt-1')}>
                <option value="CASH">{tx('Cash')}</option>
                <option value="CARD">{tx('Card')}</option>
                <option value="CHEQUE">{tx('Cheque')}</option>
                <option value="TRANSFER">{tx('Transfer')}</option>
              </select>
            </label>
          </div>
        </Step>

        <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-col gap-3 border-t border-hairline bg-surface p-5 sm:-bottom-8 sm:-mx-8 sm:-mb-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div aria-live="polite">
            {lock.by ? (
              <p className="max-w-xs text-sm font-medium text-foreground">{tx('{name} is booking this car right now.').replace('{name}', lock.by)}</p>
            ) : car && days > 0 ? (
              <>
                <p className="text-2xl font-semibold tracking-tight text-foreground">
                  {format.number(total)} <span className="text-base font-normal text-text-muted">{tx('MAD')}</span>
                </p>
                <p className="text-sm text-text-muted">
                  {agreed !== null
                    ? tx('Price agreed with the client')
                    : <>{counted(days, tx(days === 1 ? 'day' : 'days'))} × {format.number(car.pricePerDay)} {tx('MAD')}{price?.off ? <span className="font-medium text-success">, {fill(tx('{n}% less'), { n: price.off })}</span> : null}{benefit?.percent ? <span className="font-medium text-success">, {fill(tx('{n}% less'), { n: benefit.percent })} ({tx(WHY[benefit.why ?? ''] ?? 'gift')})</span> : null}{price && price.busy > 0 ? `, ${tx('busy days')}` : ''}</>}, {tx('VAT included')}
                </p>
                {can('payment.verify') &&
                  (special === null ? (
                    <button type="button" onClick={() => setSpecial(String(mine || ''))} className="h-10 text-sm font-semibold text-primary hover:underline">{tx('Change the price')}</button>
                  ) : (
                    <span className="mt-1.5 flex items-center gap-2 text-sm">
                      <input autoFocus aria-label={tx('Price of the rental (MAD)')} value={special} onChange={(e) => setSpecial(e.target.value)} type="number" min={1} inputMode="decimal" className="h-10 w-32 rounded-lg border border-border bg-surface px-3 text-foreground outline-none focus:border-primary" />
                      <button type="button" onClick={() => setSpecial(null)} className="font-semibold text-primary hover:underline">{tx('Normal price')}</button>
                    </span>
                  ))}
              </>
            ) : (
              <p className="text-sm text-text-muted">{tx('The price appears when you choose a car.')}</p>
            )}
          </div>
          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={onClose}>
              {tx('Cancel')}
            </Button>
            <Button type="submit" size="lg" variant={blocked ? 'danger' : 'primary'} disabled={!ready} isLoading={saving === 'booking'}>
              {tx('Save the booking')}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
