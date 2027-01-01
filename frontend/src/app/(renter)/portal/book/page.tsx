"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHead } from '@/components/PageHead';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { CheckCircle2 } from 'lucide-react';
import { CarCard } from '@/components/market/CarCard';
import { KindChoice } from '@/components/market/Results';
import { StaySearch } from '@/components/market/StaySearch';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { useFormatter } from '@/i18n/format';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { lessOff } from '@/lib/care';
import { addDays, fill, todayInMorocco, type MarketCar, type MarketResult } from '@/lib/site';
import { useDates } from '@/lib/useDates';

type Search = { from: string; to: string; city?: string; type?: string; page: number };
/** The price and the free days of one car, counted by the server with the prices of its agency. */
type Offer = { from: string; to: string; days: number; total: number; off: number; free: boolean };

const PROBLEM: Record<string, string> = {
  FIRST_RENTAL_IN_PERSON: 'For your first rental with this agency, please contact them directly.',
  TOO_MANY_REQUESTS_OPEN: 'You already have several requests waiting for an answer.',
};
const field = 'mt-1.5 h-12 w-full min-w-0 rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

/** The free cars of every agency, for a client with an account. */
export default function BookCar() {
  const tx = useTx();
  const dates = useDates();
  const router = useRouter();
  const [search, setSearch] = useState<Search>(() => ({ from: addDays(todayInMorocco(), 1), to: addDays(todayInMorocco(), 4), page: 1 }));
  const [result, setResult] = useState<MarketResult | null>(null);
  const [state, setState] = useState<'busy' | 'ready' | 'failed'>('busy');
  const [chosen, setChosen] = useState<MarketCar | null>(null);
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    setState('busy');
    try {
      const { data } = await api.get<MarketResult>('/public/market', { params: search });
      if (mine !== turn.current) return;
      setResult((old) => (search.page > 1 && old ? { ...data, items: [...old.items, ...data.items.filter((c) => !old.items.some((o) => o.id === c.id))] } : data));
      setState('ready');
    } catch {
      if (mine === turn.current) setState('failed');
    }
  }, [search]);
  useEffect(() => {
    void load();
  }, [load]);

  const cities = result?.cities ?? [];
  return (
    <div className="space-y-8 pb-16">
      <PageHead title={tx('Book a car')} text={tx('The free cars of all agencies. Choose your days, then your car.')} />
      <StaySearch
        key={cities.length ? 'ready' : 'first'}
        from={search.from}
        to={search.to}
        city={search.city}
        cities={cities.some((c) => c.name === search.city) || !search.city ? cities : [{ name: search.city }, ...cities]}
        busy={state === 'busy'}
        onSearch={(s) => setSearch({ ...s, page: 1 })}
      />

      {state === 'failed' ? (
        <div role="alert" className="rounded-2xl border border-hairline bg-surface p-8 text-center">
          <p className="text-foreground">{tx('Connection problem')}</p>
          <Button variant="outline" className="mt-4" onClick={load}>{tx('Try again')}</Button>
        </div>
      ) : !result || (state === 'busy' && search.page === 1) ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">{[0, 1, 2].map((n) => <SkeletonCard key={n} />)}</div>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <p aria-live="polite" className="text-text-muted">{fill(tx(result.total === 1 ? '1 car free, {from} – {to}' : '{n} cars free, {from} – {to}'), { n: result.total, from: dates.medium(result.from), to: dates.medium(result.to) })}</p>
            <KindChoice types={result.types} value={search.type ?? ''} onChange={(type) => setSearch((s) => ({ ...s, type, page: 1 }))} />
          </div>
          {!result.items.length ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface px-6 py-14 text-center">
              <p className="text-lg font-semibold text-foreground">{tx('No car is free with these choices.')}</p>
              <p className="mt-1 text-text-muted">{tx('Try other days, another city or another kind of car.')}</p>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
              {result.items.map((car) => <li key={car.id}><CarCard car={car} stay={result} onChoose={() => setChosen(car)} /></li>)}
            </ul>
          )}
          {result.page < result.pages && (
            <Button variant="outline" className="mx-auto flex" isLoading={state === 'busy'} onClick={() => setSearch((s) => ({ ...s, page: s.page + 1 }))}>{tx('Show more')}</Button>
          )}
        </>
      )}

      {chosen && result && <Ask key={chosen.id} car={chosen} stay={result} onClose={() => setChosen(null)} onSee={() => router.push('/portal/history')} />}
    </div>
  );
}

/** The days, the price, and one button. An agency that does not know the client yet also gets a phone number. */
function Ask({ car, stay, onClose, onSee }: { car: MarketCar; stay: { from: string; to: string }; onClose: () => void; onSee: () => void }) {
  const tx = useTx();
  const locale = useLocale();
  const format = useFormatter();
  const [days, setDays] = useState({ from: stay.from, to: stay.to });
  const [offer, setOffer] = useState<Offer | null>(null);
  /** null = this agency knows the client. */
  const [phone, setPhone] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<'booked' | 'asked' | null>(null);
  const today = todayInMorocco();
  /** What this agency takes off for this client. */
  const [less, setLess] = useState(0);
  useEffect(() => {
    api.get<{ slug: string | null; percent: number }[]>('/portal/benefits').then((r) => setLess(r.data.find((b) => b.slug === car.agency.slug)?.percent ?? 0), () => {});
  }, [car.agency.slug]);

  useEffect(() => {
    let on = true;
    setOffer(null);
    api.get<Offer>(`/public/market/cars/${car.id}`, { params: days }).then((r) => on && setOffer(r.data), () => on && setProblem(tx('Connection problem')));
    return () => {
      on = false;
    };
  }, [car.id, days, tx]);

  const change = (next: { from: string; to: string }) => {
    setProblem('');
    setDays(next);
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone !== null && phone.replace(/\D/g, '').length < 9) return setProblem(tx('Write a phone number the agency can call.'));
    setBusy(true);
    setProblem('');
    try {
      const { data } = await api.post<{ asked?: boolean; phone?: string }>('/portal/bookings', { carId: car.id, startDate: `${days.from}T10:00:00.000Z`, endDate: `${days.to}T10:00:00.000Z`, locale, ...(phone !== null && { phone: phone.trim() }) });
      if (data.phone) setPhone(data.phone);
      setSent(data.asked ? 'asked' : 'booked');
    } catch (err) {
      const answer = (err as { response?: { status?: number; data?: { code?: string; phone?: string; message?: string } } }).response;
      const code = answer?.data?.code ?? '';
      if (code === 'FIRST_RENTAL_PHONE') setPhone(answer?.data?.phone ?? '');
      else if (PROBLEM[code]) setProblem(tx(PROBLEM[code]));
      else if (/already booked|not free/i.test(String(answer?.data?.message))) setProblem(tx('This car is taken on these days. Press other days.'));
      else setProblem(tx(answer?.status === 403 ? 'This car cannot be booked online. Please contact the agency.' : 'Your request was not sent. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={sent ? tx('Request sent') : `${car.brand} ${car.model}`} description={car.agency.name}>
      {sent ? (
        <div className="space-y-5 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-success" strokeWidth={1.5} />
          <p className="text-text-muted">{car.agency.isDemo ? tx('This is an example agency: nobody will call you.') : sent === 'asked' ? fill(tx('{agency} calls you on {phone} to confirm.'), { agency: car.agency.name, phone: `\u2066${phone}\u2069` }) : tx('The agency will answer soon. You can follow it in My rentals.')}</p>
          <Button className="w-full" onClick={onSee}>{tx('See my rentals')}</Button>
        </div>
      ) : (
        <form onSubmit={send} noValidate className="space-y-5">
          <AgencyImage src={car.photos[0]} alt={`${car.brand} ${car.model}`} slot="car" ratio="16 / 9" />
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm text-text-muted">
              {tx('First day')}
              <input type="date" value={days.from} min={today} onChange={(e) => e.target.value && change({ from: e.target.value, to: days.to > e.target.value ? days.to : addDays(e.target.value, 3) })} className={field} />
            </label>
            <label className="text-sm text-text-muted">
              {tx('Last day')}
              <input type="date" value={days.to} min={addDays(days.from, 1)} onChange={(e) => e.target.value && change({ ...days, to: e.target.value })} className={field} />
            </label>
          </div>
          <div aria-live="polite" className="flex min-h-14 items-center justify-between gap-4 rounded-xl bg-surface-raised px-4 py-3">
            {!offer ? (
              <span className="text-sm text-text-muted">…</span>
            ) : offer.free ? (
              <>
                <span className="text-sm text-text-muted">{fill(tx(offer.days === 1 ? 'for 1 day' : 'for {n} days'), { n: offer.days })}{!!offer.off && <>, <span className="font-semibold text-success">{fill(tx('{n}% less'), { n: offer.off })}</span></>}{less > 0 && <>, <span className="font-semibold text-success">{fill(tx('{n}% less for you'), { n: less })}</span></>}</span>
                <span className="text-xl font-semibold text-foreground">{format.number(lessOff(offer.total, less))} {tx('MAD')}</span>
              </>
            ) : (
              <span className="text-sm font-medium text-danger">{tx('This car is taken on these days. Press other days.')}</span>
            )}
          </div>
          {phone !== null && (
            <label className="block text-sm text-text-muted">
              <span className="mb-3 block text-base text-foreground">{fill(tx('It is your first rental with {agency}. Write your phone number: they call you to confirm.'), { agency: car.agency.name })}</span>
              {tx('Your phone')}
              <input autoFocus type="tel" dir="ltr" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="06 12 34 56 78" className={`${field} rtl:text-right`} />
            </label>
          )}
          {problem && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{problem}</p>}
          <Button type="submit" size="lg" className="w-full" isLoading={busy} disabled={!offer?.free}>{tx('Send request')}</Button>
          <p className="text-center text-sm text-text-muted">{tx('You pay at the agency.')}</p>
        </form>
      )}
    </Modal>
  );
}
