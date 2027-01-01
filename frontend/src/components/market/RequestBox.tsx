"use client";

import { listed } from '@/i18n/count';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { CheckCircle2, MessageCircle, Phone } from 'lucide-react';
import api from '@/lib/api';
import { useTx } from '@/i18n/tx';
import { daysBetween, fill, isBusy, telLink, whatsappLink, type CarPageData } from '@/lib/site';
import { EXTRA_WORD } from '@/lib/extras';
import { extraPrice, OFFERED, quote, type ExtraKind } from '@/lib/price';
import { useDates } from '@/lib/useDates';
import { VISITOR } from '@/lib/visitor';
import { mainSite } from '@/lib/hosts';
import { useAuth } from '@/lib/contexts/AuthContext';
import { DayPicker } from './DayPicker';
import { PricePlate } from './PricePlate';

const field =
  'h-12 w-full rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none placeholder:text-text-faint focus:border-primary focus:ring-2 focus:ring-primary/30 aria-[invalid=true]:border-danger';

/** Days, name, phone, send. The agency calls back; nothing is paid here. */
export function RequestBox({ car, own }: { car: CarPageData; own: boolean }) {
  const tx = useTx();
  const locale = useLocale();
  const format = useFormatter();
  const dates = useDates();
  const { agency } = car;
  const name = `${car.brand} ${car.model}`;
  const [stay, setStay] = useState({ from: car.from, to: car.to });
  const [busy, setBusy] = useState(car.busy);
  const [form, setForm] = useState({ name: '', phone: '', email: '', message: '', website: '', place: '', time: '' });
  const [wrong, setWrong] = useState<'name' | 'phone' | 'email' | null>(null);
  const [error, setError] = useState('');
  const [extras, setExtras] = useState<ExtraKind[]>([]);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const answer = useRef<HTMLDivElement>(null);
  // The answer replaces a long form: bring it into view, also for people who listen to the page.
  useEffect(() => {
    if (!sent) return;
    answer.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    answer.current?.focus({ preventScroll: true });
  }, [sent]);

  // The second time, the visitor does not write the same things again. Only this browser keeps them.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(VISITOR) ?? '{}');
      setForm((f) => ({ ...f, name: String(saved.name ?? ''), phone: String(saved.phone ?? ''), email: String(saved.email ?? '') }));
    } catch {
      // A private window: the fields stay empty.
    }
  }, []);

  // Logged in as a client: nothing to write again, and the request appears in their page.
  const { user } = useAuth();
  const client = user?.role === 'RENTER' && !user.demo ? user : null;
  useEffect(() => {
    if (!client) return;
    setForm((f) => ({ ...f, name: client.name, email: client.email }));
    api.get<{ phone: string }>('/portal/profile').then((r) => r.data.phone && setForm((f) => ({ ...f, phone: r.data.phone })), () => {});
  }, [client]);

  const days = daysBetween(stay.from, stay.to);
  const price = quote(car.pricePerDay, stay.from, stay.to, car.rules);
  const offered = OFFERED.flatMap((kind) => {
    const e = car.rules.extras[kind];
    return e ? [{ kind, ...e, total: extraPrice(e, days) }] : [];
  });
  const total = offered.filter((e) => extras.includes(e.kind)).reduce((sum, e) => sum + e.total, price.total);
  /** The visitor wants the car somewhere else than at the agency. */
  const away = extras.includes('AIRPORT') || extras.includes('DELIVERY');
  const taken = isBusy(busy, stay.from, stay.to);
  const message = fill(tx('Hello, I would like to rent the {car} from {from} to {to}.'), { car: name, from: dates.medium(stay.from), to: dates.medium(stay.to) });
  const chat = whatsappLink(agency.businessPhone, message);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    if (wrong === key) setWrong(null);
  };

  const choose = (from: string, to: string) => {
    setStay({ from, to });
    setError('');
    const url = new URL(window.location.href);
    url.searchParams.set('from', from);
    url.searchParams.set('to', to);
    window.history.replaceState(null, '', url);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad = !form.name.trim() ? 'name' : form.phone.replace(/\D/g, '').length < 8 ? 'phone' : form.email && !/^\S+@\S+\.\S+$/.test(form.email.trim()) ? 'email' : null;
    setWrong(bad);
    if (bad) {
      document.getElementById(`ask-${bad}`)?.focus();
      return;
    }
    setSending(true);
    setError('');
    try {
      await api.post('/public/requests', {
        carId: car.id,
        from: stay.from,
        to: stay.to,
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        message: form.message.trim() || undefined,
        // Asked only when the visitor wants the car at the airport or at the door.
        place: (away && form.place.trim()) || undefined,
        time: (away && form.time) || undefined,
        website: form.website || undefined,
        extras: extras.length ? extras : undefined,
        locale,
        source: own ? 'SITE' : 'MARKET',
      });
      try {
        localStorage.setItem(VISITOR, JSON.stringify({ name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() }));
      } catch {
        // Not saved for next time, that is all.
      }
      setSent(true);
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 409) {
        setBusy((b) => [...b, stay]);
        setError(tx('Somebody just took this car for these days. Choose other days.'));
      } else if (status === 429) setError(tx('You already sent many requests today. Please call the agency.'));
      else setError(tx('The request was not sent. Check your internet and try again.'));
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div ref={answer} tabIndex={-1} className="rounded-2xl bg-surface p-6 outline-none ring-1 ring-hairline sm:p-8" role="status">
        <CheckCircle2 className="h-12 w-12 text-success" />
        <h2 className="mt-4 text-2xl font-semibold tracking-tight">{tx('Your request is sent')}</h2>
        <p className="mt-2 text-text-muted">
          {agency.isDemo
            ? tx('This is an example agency: nobody will call you. A real agency receives your request right now, by email and in CarHub.')
            : fill(tx('{agency} calls you on {phone} to confirm.'), { agency: agency.name, phone: `\u2066${form.phone}\u2069` })}
        </p>
        <dl className="mt-5 divide-y divide-hairline border-y border-hairline text-sm">
          {[
            [tx('Car'), name],
            [tx('The car leaves'), dates.long(stay.from)],
            [tx('The car comes back'), dates.long(stay.to)],
            ...(extras.length ? [[tx('Extras'), listed(offered.filter((e) => extras.includes(e.kind)).map((e) => tx(EXTRA_WORD[e.kind])))]] : []),
            ...(away && (form.place.trim() || form.time) ? [[tx('Where and when'), [form.time, form.place.trim()].filter(Boolean).join(', ')]] : []),
            [tx('Price'), `${format.number(total)} ${tx('MAD')}`],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-text-muted">{k}</dt><dd className="text-end font-semibold">{v}</dd></div>
          ))}
        </dl>
        {!agency.isDemo && (
          <div className="mt-6 grid gap-3">
            {client ? (
              <Link href="/portal/history" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary font-semibold text-primary-foreground hover:bg-primary/90">{tx('Follow it in my page')}</Link>
            ) : (
              <a href={mainSite('/signup/client')} className="rounded-xl bg-primary/10 px-4 py-3 text-sm text-foreground hover:bg-primary/15">
                <span className="block font-semibold text-primary">{tx('Create a client account')}</span>
                {tx('See the answer online, and do not write your name and phone again.')}
              </a>
            )}
            {chat && <a href={chat} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border font-semibold hover:border-primary"><MessageCircle className="h-5 w-5" />{tx('Write on WhatsApp too')}</a>}
            {agency.businessPhone && <a href={telLink(agency.businessPhone)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border font-semibold hover:border-primary"><Phone className="h-4 w-4" />{tx('Call the agency')}</a>}
          </div>
        )}
      </div>
    );
  }

  return (
    <form id="ask" onSubmit={send} noValidate className="scroll-mt-24 rounded-2xl bg-surface p-5 ring-1 ring-hairline sm:p-7">
      <PricePlate size="lg" price={format.number(car.pricePerDay)} unit={tx('day')} />
      <div className="mt-5"><DayPicker from={stay.from} to={stay.to} busy={busy} onChange={choose} /></div>

      <div className="mt-5 border-y border-hairline py-4">
        {taken ? (
          <p className="font-semibold text-danger">{tx('This car is taken on these days. Press other days.')}</p>
        ) : (
          <div className="flex items-end justify-between gap-4">
            <p className="text-sm text-text-muted">
              <span className="block font-medium text-foreground">{dates.medium(stay.from)} – {dates.medium(stay.to)}</span>
              {fill(tx(days === 1 ? 'for 1 day' : 'for {n} days'), { n: days })}
              {price.off > 0 && <span className="font-semibold text-success">, {fill(tx('{n}% less'), { n: price.off })}</span>}
              {price.busy > 0 && <span className="block">{tx('Weekends and holidays cost a little more.')}</span>}
            </p>
            <p className="text-2xl font-bold tracking-tight tabular">{format.number(total)} <span className="text-base font-semibold">{tx('MAD')}</span></p>
          </div>
        )}
      </div>

      {offered.length > 0 && (
        <fieldset className="mt-5">
          <legend className="mb-2 text-sm font-medium">{tx('Do you need something more?')}</legend>
          <div className="grid gap-2">
            {offered.map((e) => (
              <label key={e.kind} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-4 py-2 has-checked:border-primary has-checked:bg-primary/5">
                <input type="checkbox" checked={extras.includes(e.kind)} onChange={() => setExtras((list) => (list.includes(e.kind) ? list.filter((k) => k !== e.kind) : [...list, e.kind]))} className="h-5 w-5 accent-primary" />
                <span className="min-w-0 flex-1 font-medium">{tx(EXTRA_WORD[e.kind])}</span>
                <span className="shrink-0 text-sm text-text-muted">{format.number(e.price)} {tx('MAD')}{e.per === 'DAY' && ` ${tx('per day')}`}</span>
              </label>
            ))}
          </div>
          {away && (
            <div className="mt-3 grid grid-cols-[7.5rem_1fr] gap-3">
              <label className="grid gap-1.5 text-sm font-medium">
                {tx('At what hour?')}
                <input value={form.time} onChange={set('time')} type="time" className={field} />
              </label>
              <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                {tx('Where exactly?')}
                <input value={form.place} onChange={set('place')} dir="auto" maxLength={120} autoComplete="off" placeholder={tx(extras.includes('AIRPORT') ? 'For example: Mohammed V airport, terminal 1' : 'For example: the name of the hotel, or the address')} className={field} />
              </label>
            </div>
          )}
        </fieldset>
      )}

      <div className="mt-5 grid gap-4">
        <label className="grid gap-1.5 text-sm font-medium">
          {tx('Your name')}
          <input id="ask-name" value={form.name} onChange={set('name')} autoComplete="name" maxLength={80} aria-invalid={wrong === 'name'} className={field} />
          {wrong === 'name' && <span className="text-danger">{tx('Write your name.')}</span>}
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          {tx('Your phone')}
          <input id="ask-phone" value={form.phone} onChange={set('phone')} type="tel" autoComplete="tel" inputMode="tel" dir="ltr" maxLength={24} placeholder="06 12 34 56 78" aria-invalid={wrong === 'phone'} className={`${field} rtl:text-right`} />
          {wrong === 'phone' && <span className="text-danger">{tx('Write a phone number the agency can call.')}</span>}
        </label>
        {client && <p className="text-sm text-text-muted">{fill(tx('You are logged in as {email}.'), { email: client.email })}</p>}
        <details className="group" open={wrong === 'email' || undefined}>
          <summary className="w-fit cursor-pointer text-sm font-semibold text-primary">{tx(client ? 'Add a message' : 'Add an email or a message')}</summary>
          <div className="mt-3 grid gap-4">
            <label className={client ? 'hidden' : 'grid gap-1.5 text-sm font-medium'}>
              {tx('Email (you get the answer there too)')}
              <input id="ask-email" value={form.email} onChange={set('email')} type="email" autoComplete="email" dir="ltr" maxLength={160} aria-invalid={wrong === 'email'} className={`${field} rtl:text-right`} />
              {wrong === 'email' && <span className="text-danger">{tx('This email is not complete.')}</span>}
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              {tx('Message')}
              <textarea value={form.message} onChange={set('message')} rows={3} maxLength={500} placeholder={tx('For example: I land at the airport at 10:00.')} className={`${field} h-auto py-3`} />
            </label>
          </div>
        </details>
        {/* Only programs see and fill this one. */}
        <input value={form.website} onChange={set('website')} name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{error}</p>}
      <button type="submit" disabled={sending || taken} className="mt-5 inline-flex min-h-14 w-full items-center justify-center rounded-xl bg-primary px-6 text-lg font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50">
        {sending ? tx('Sending…') : tx('Ask for this car')}
      </button>
      <p className="mt-3 text-center text-sm text-text-muted">{tx('You pay nothing now.')} {fill(tx('Only {agency} gets your name and phone.'), { agency: agency.name })}</p>
    </form>
  );
}
