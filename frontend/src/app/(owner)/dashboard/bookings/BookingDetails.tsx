"use client";

import { rawMessage } from '@/lib/server-says';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFormatter } from '@/i18n/format';
import { ArrowRight, CalendarPlus, MessageCircle, Phone, Star } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { useToast } from '@/lib/contexts/ToastContext';
import { bookingDays } from '@/components/booking/availability';
import { useDates } from '@/lib/useDates';
import { counted } from '@/i18n/count';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { fill, whatsappLink } from '@/lib/site';
import { cn } from '@/lib/utils';
import { StatusChip } from './BookingRow';
import { firstDay, lastDay } from './calendar';
import { BOOKING_STATUS_STYLES, BOOKING_TRANSITIONS, type Booking, type BookingStatus } from './types';
import { Can } from '@/components/Can';
import { hasIdNumber } from '@/lib/id-number';
import { usePrices } from '@/lib/usePrices';
import { fuelWord } from '@/lib/extras';
import { BillLines } from './BillLines';
import { BillBox } from './BillBox';
import { ChangeBox } from './ChangeBox';
import { MoneyBox } from './MoneyBox';
import { ContractBox } from './ContractBox';
import { HandoverBox } from './HandoverBox';
import { ClientPageBox } from './ClientPageBox';
import { ReviewAsk } from './ReviewAsk';
import { DepositBox } from './DepositBox';
import { hasPhotos, PhotosBox } from './PhotosBox';
import { OpenPart } from './Part';
import { DeskStep, type DeskAnswer } from './DeskStep';
import { IdNumberBox } from './IdNumberBox';

const field =
  'h-12 w-full rounded-xl border border-border bg-surface px-4 text-sm text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

const contact = 'flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground hover:border-primary/50';

/** What an agency writes to its client at this moment of the rental. */
const HELLO: Record<BookingStatus, string> = {
  REQUESTED: 'Hello {name}, this is {agency}. You asked for the {car}.',
  APPROVED: 'Hello {name}, the {car} is booked for you from {from} to {to}. Price: {price} MAD. {agency}',
  ACTIVE: 'Hello {name}, a small reminder: the {car} comes back on {to}. Thank you. {agency}',
  OVERDUE: 'Hello {name}, the {car} was expected back on {to}. Please call us. {agency}',
  COMPLETED: 'Hello {name}, thank you for your rental with {agency}.',
  CANCELLED: 'Hello {name}, your booking of the {car} is cancelled. {agency}',
};

const hasPaid = (b: Booking) => !!b.invoices?.some((i) => i.status === 'PAID' || i.status === 'PARTIAL');

/** The first thing that is not done yet, so the window opens at the right place. */
function nextPart(b: Booking, left: number | null): string | null {
  const signed = !!b.contracts?.length;
  const deposit = b.depositStatus === 'PENDING' && b.depositAmount > 0;
  if (b.status === 'APPROVED') return !signed ? 'contract' : left ? 'money' : deposit ? 'deposit' : left === 0 && b.guardianReports && !hasPhotos(b, 'OUT') ? 'photos' : null;
  if (b.status === 'ACTIVE' || b.status === 'OVERDUE') return !signed ? 'contract' : left ? 'money' : null;
  if (b.status === 'COMPLETED') return left ? 'money' : b.depositStatus === 'HELD' ? 'deposit' : left === 0 ? 'review' : null;
  return b.status === 'CANCELLED' ? 'money' : null;
}

const DONE_TEXT: Partial<Record<BookingStatus, string>> = {
  APPROVED: 'The booking is confirmed',
  ACTIVE: 'The car is with the client',
  COMPLETED: 'The car is back',
  CANCELLED: 'The booking is cancelled',
};

/** Everything about one booking, with the next step as the biggest button. */
export function BookingDetails({
  booking,
  onClose,
  onChanged,
}: {
  booking: Booking | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const { user, can } = useAuth();
  const { showToast } = useToast();
  const [current, setCurrent] = useState<Booking | null>(booking);
  const [review, setReview] = useState<Booking | null>(null);
  /** undefined = the first thing that is not done yet; null = the person closed everything. */
  const [part, setPart] = useState<string | null | undefined>(undefined);
  const [left, setLeft] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [desk, setDesk] = useState(false);
  const [changing, setChanging] = useState(false);
  const rules = usePrices(!!booking);
  /** The car came back in this window: the rating of the client is asked when the window closes. */
  const [justBack, setJustBack] = useState<Booking | null>(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');

  /** After a change the server knows best: new lines on the bill, what is paid, who signed. */
  const refresh = useCallback((id: string) => api.get<Booking>(`/bookings/${id}`).then(({ data }) => setCurrent((now) => (now?.id === id ? data : now)), () => undefined), []);

  useEffect(() => {
    setCurrent(booking);
    setPart(undefined);
    setLeft(null);
    setConfirming(false);
    setDesk(false);
    // The list knows less than the server: who filmed the car, for example.
    if (booking) void refresh(booking.id);
  }, [booking, refresh]);

  const run = async (work: () => Promise<void>, failed: string) => {
    setBusy(true);
    try {
      await work();
    } catch (err: any) {
      const text = String(rawMessage(err) ?? '');
      showToast(
        'danger',
        tx(failed),
        /overlapping|already booked|Another client has/i.test(text)
          ? tx('Another booking already uses this car on these days.')
          : tx('Please try again.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const move = (b: Booking, to: BookingStatus, { fuelCost, ...answer }: DeskAnswer = {}) =>
    run(async () => {
      await api.patch(`/bookings/${b.id}/status`, { status: to, ...answer });
      if (fuelCost) await api.post(`/bookings/${b.id}/extras`, { kind: 'FUEL', amount: fuelCost });
      showToast('success', tx(DONE_TEXT[to] ?? 'Booking updated'), `${b.customer.firstName} ${b.customer.lastName}`);
      onChanged();
      if (to === 'CANCELLED' && hasPaid(b)) {
        // The window stays: the money that goes back is the next thing to write.
        setConfirming(false);
        await refresh(b.id);
        return;
      }
      if (to === 'COMPLETED') {
        // The client is still at the desk: the window stays for the money and the deposit.
        setDesk(false);
        setPart(undefined);
        setJustBack(b);
        await refresh(b.id);
        return;
      }
      onClose();
    }, 'The booking was not changed');

  const close = () => {
    onClose();
    if (!justBack) return;
    setStars(0);
    setComment('');
    setReview(justBack);
    setJustBack(null);
  };

  const answerMoreDays = (b: Booking, accept: boolean) =>
    run(async () => {
      const { data } = await api.patch(`/bookings/${b.id}/extension`, { accept });
      setCurrent({
        ...b,
        extensions: [],
        ...(accept ? { endDate: data.endDate, totalPrice: Number(data.totalPrice), status: data.status } : {}),
      });
      showToast(
        'success',
        tx(accept ? 'The client keeps the car longer' : 'You said no'),
        tx('The client sees your answer in their account.'),
      );
      onChanged();
    }, 'The answer was not saved');

  const sendReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!review) return;
    void run(async () => {
      await api.post('/trust/reviews', { bookingId: review.id, rating: stars, comment: comment.trim() || undefined });
      showToast('success', tx('Review saved'), tx('The score of this client is up to date.'));
      setReview(null);
    }, 'The review was not saved');
  };

  const b = current;
  const next = b ? BOOKING_TRANSITIONS[b.status].find((s) => s.to !== 'CANCELLED') : undefined;
  const canCancel = !!b && BOOKING_TRANSITIONS[b.status].some((s) => s.to === 'CANCELLED');
  const needsId = !!b?.customer.identityNumber && !hasIdNumber({ identityNumber: b.customer.identityNumber });
  const days = b ? bookingDays(firstDay(b), lastDay(b)) : 0;
  const openPart = b ? (part === undefined ? nextPart(b, left) : part) : null;
  const parts = useMemo(() => ({ open: openPart, toggle: (name: string) => setPart(openPart === name ? null : name) }), [openPart]);
  const atDesk = !!next && desk && (next.to === 'ACTIVE' || next.to === 'COMPLETED');
  const missing = b
    ? [
        ...(b.contracts?.length ? [] : [tx('The contract is not signed')]),
        ...(left ? [fill(tx('{n} MAD left to pay'), { n: format.number(left, { maximumFractionDigits: 2 }) })] : []),
        ...(b.guardianReports && can('inspection.perform') && next?.to === 'ACTIVE' && !hasPhotos(b, 'OUT') ? [tx('There are no photos of the car')] : []),
      ]
    : [];
  /** A part of the window changed something: show it now, then ask the server for the rest. */
  const changed = (some: Partial<Booking>, stay = false) => {
    if (!b) return;
    setCurrent({ ...b, ...some });
    // Most parts are a step of the rental: the window goes on to the next one. `stay` keeps this part open.
    if (!stay) setPart(undefined);
    onChanged();
    void refresh(b.id);
  };
  const chat = b && whatsappLink(b.customer.phone, fill(tx(HELLO[b.status]), { name: b.customer.firstName, agency: user?.agencyName ?? '', car: `${b.car.brand} ${b.car.model}`, from: dates.long(firstDay(b)), to: dates.long(lastDay(b)), price: format.number(b.totalPrice) }).trim());

  return (
    <>
      <Modal isOpen={!!booking && !!b} onClose={close} title={tx('Booking')} description={b ? tx(BOOKING_STATUS_STYLES[b.status].help) : undefined}
        footer={
          b && next && !atDesk && !changing && can('booking.manage') ? (
            <Button size="lg" className="w-full" disabled={needsId && next.to === 'ACTIVE'} isLoading={busy} onClick={() => (next.to === 'ACTIVE' || next.to === 'COMPLETED' ? setDesk(true) : move(b, next.to))}>
              {tx(next.label)}
            </Button>
          ) : undefined
        }
      >
        {b && (
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <CarPhoto src={b.car.imageUrl} alt="" className="w-28 shrink-0" rounded="rounded-xl" />
              <div className="min-w-0 flex-1">
                <p dir="auto" className="truncate text-lg font-semibold text-foreground">
                  {b.car.brand} {b.car.model}
                </p>
                <p dir="ltr" className="text-sm text-text-muted rtl:text-end">
                  {b.car.licensePlate}
                </p>
                <StatusChip status={b.status} className="mt-2" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-raised p-4">
              <Avatar name={`${b.customer.firstName} ${b.customer.lastName}`} size={44} />
              <div className="min-w-0 flex-1">
                <p dir="auto" className="truncate text-base font-semibold text-foreground">
                  {b.customer.firstName} {b.customer.lastName}
                </p>
                <p dir="ltr" className="text-sm text-text-muted rtl:text-end">
                  {b.customer.phone}
                </p>
              </div>
              <div className="flex w-full gap-2 sm:w-auto">
                <a href={`tel:${b.customer.phone}`} className={contact}>
                  <Phone className="h-4 w-4" /> {tx('Call')}
                </a>
                {chat && (
                  <a href={chat} target="_blank" rel="noopener noreferrer" className={contact}>
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </a>
                )}
              </div>
            </div>

            {atDesk ? (
              <DeskStep booking={b} back={next!.to === 'COMPLETED'} rules={rules} busy={busy} missing={missing} onCancel={() => setDesk(false)} onDone={(answer) => move(b, next!.to, answer)} />
            ) : (
              <>
            {b.extensions?.[0] && (
              <section className="rounded-2xl border border-primary/40 bg-primary/5 p-4 sm:p-5">
                <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <CalendarPlus className="h-5 w-5 text-primary" /> {tx('The client asks for more days')}
                </h3>
                <p className="mt-2 text-sm text-foreground">
                  {tx('New last day:')} <strong>{dates.medium(b.extensions[0].newEndDate.slice(0, 10))}</strong>,{' '}
                  <strong className="whitespace-nowrap">+{format.number(Number(b.extensions[0].extraPrice))} {tx('MAD')}</strong>
                </p>
                <p className="mt-1 text-sm text-text-muted">{tx('The car is free on these days.')}</p>
                <Can right="booking.manage">
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Button variant="outline" disabled={busy} onClick={() => answerMoreDays(b, false)}>
                      {tx('No')}
                    </Button>
                    <Button isLoading={busy} onClick={() => answerMoreDays(b, true)}>
                      {tx('Yes, give more days')}
                    </Button>
                  </div>
                </Can>
              </section>
            )}

            {needsId && b.status !== 'CANCELLED' && b.status !== 'COMPLETED' && (
              <IdNumberBox
                customerId={b.customer.id}
                onSaved={(identityNumber) => {
                  changed({ customer: { ...b.customer, identityNumber } });
                }}
              />
            )}

            {b.status === 'COMPLETED' && (!!left || b.depositStatus === 'HELD') && (
              <section className="rounded-2xl bg-warning/10 p-4 text-sm text-foreground">
                <h3 className="font-semibold">{tx('Before the client goes')}</h3>
                <ul className="mt-1.5 list-disc space-y-1 ps-5">
                  {!!left && <li>{fill(tx('The client still pays {n} MAD'), { n: format.number(left, { maximumFractionDigits: 2 }) })}</li>}
                  {b.depositStatus === 'HELD' && <li>{fill(tx('Give the deposit back: {n} MAD'), { n: format.number(b.depositAmount) })}</li>}
                </ul>
              </section>
            )}

            <div>
            <dl className="divide-y divide-hairline text-sm">
              <div className="flex items-center justify-between gap-4 pb-3">
                <dt className="text-text-muted">{tx('Dates')}</dt>
                <dd className="flex flex-wrap items-center justify-end gap-x-2 text-end font-medium text-foreground">
                  {dates.medium(firstDay(b))} <ArrowRight className="h-3.5 w-3.5 text-text-faint rtl:rotate-180" /> {dates.medium(lastDay(b))}
                  <span className="font-normal text-text-muted">
                    ({counted(days, tx(days === 1 ? 'day' : 'days'))})
                  </span>
                </dd>
              </div>
              {b.kmOut != null && (
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-text-muted">{tx('Kilometers')}</dt>
                  <dd className="flex flex-wrap items-center justify-end gap-x-2 text-end text-foreground">
                    <span className="font-medium">{format.number(b.kmOut)}</span>{b.fuelOut != null && <span className="text-text-muted">({fuelWord(b.fuelOut, tx)})</span>}
                    {b.kmIn != null && <><ArrowRight className="h-3.5 w-3.5 text-text-faint rtl:rotate-180" /> <span className="font-medium">{format.number(b.kmIn)}</span>{b.fuelIn != null && <span className="text-text-muted">({fuelWord(b.fuelIn, tx)})</span>}</>}
                  </dd>
                </div>
              )}
            </dl>
            <BillLines booking={b} rules={rules} onChanged={changed} />
            <ChangeBox key={b.id} booking={b} onChanged={changed} onOpen={setChanging} />
            </div>

            <OpenPart.Provider value={parts}>
              <div className="divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline">
                <HandoverBox booking={b} onChanged={(some) => changed(some, true)} />
                {b.status !== 'CANCELLED' && <ContractBox booking={b} onChanged={changed} onSigned={(contracts) => changed({ contracts })} />}
                <MoneyBox booking={b} onLeft={setLeft} onChanged={() => changed({})} />
                <DepositBox booking={b} onChanged={changed} />
                <PhotosBox booking={b} />
                <BillBox booking={b} />
                <ClientPageBox booking={b} />
                <ReviewAsk booking={b} />
              </div>
            </OpenPart.Provider>

            {canCancel && !confirming && (
              <Can right={b.status === 'OVERDUE' ? 'payment.verify' : 'booking.manage'}><Button variant="ghost" className="w-full text-danger hover:text-danger" onClick={() => setConfirming(true)}>
                {tx('Cancel the booking')}
              </Button></Can>
            )}
            {confirming && (
              <div className="rounded-2xl bg-danger/10 p-4">
                <p className="text-sm text-foreground">{tx('Cancel this booking? The car becomes free again. This cannot be undone.')}</p>
                <p className="mt-2 text-sm text-foreground">{tx('Call the client to say it.')}</p>
                {hasPaid(b) && <p className="mt-2 text-sm font-medium text-foreground">{tx('The client already paid. After this, write the money you give back.')}</p>}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => setConfirming(false)}>
                    {tx('No, go back')}
                  </Button>
                  <Button variant="danger" isLoading={busy} onClick={() => move(b, 'CANCELLED')}>
                    {tx('Yes, cancel it')}
                  </Button>
                </div>
              </div>
            )}
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal isOpen={!!review} onClose={() => setReview(null)} title={tx('How was this client?')} description={tx('Your rating helps other agencies')}>
        {review && (
          <form onSubmit={sendReview} className="space-y-5">
            <div className="flex items-center gap-3">
              <Avatar name={`${review.customer.firstName} ${review.customer.lastName}`} size={44} />
              <p className="text-base font-semibold text-foreground">
                {review.customer.firstName} {review.customer.lastName}
              </p>
            </div>
            <div role="radiogroup" aria-label={tx('Rating (1–5)')} className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n}/5`} onClick={() => setStars(n)} className="rounded-lg p-1.5">
                  <Star aria-hidden className={cn('h-9 w-9', n <= stars ? 'fill-warning text-warning' : 'text-border')} />
                </button>
              ))}
            </div>
            <label className="block text-sm text-text-muted">
              {tx('Comment (optional)')}
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className={cn(field, 'mt-1 h-24 py-3')}
                placeholder={tx('How did the rental go?')}
              />
            </label>
            <div className="flex gap-3">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setReview(null)}>
                {tx('Skip')}
              </Button>
              <Button type="submit" className="flex-1" disabled={!stars} isLoading={busy}>
                {tx('Send review')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
