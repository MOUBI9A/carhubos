"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { Plus, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { addDays, todayIso } from '@/components/booking/availability';
import { useTx } from '@/i18n/tx';
import { isLocale, localeToBcp47 } from '@/i18n/config';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { EXTRA_WORD } from '@/lib/extras';
import { NO_RULES, OFFERED, quote, readRules, type ExtraKind, type Per, type PriceRules } from '@/lib/price';
import { fill } from '@/lib/site';
import { cn } from '@/lib/utils';
import type { FleetCar } from '../fleet/types';

const input = 'h-12 w-full rounded-xl border border-hairline bg-surface px-4 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

/** Numbers stay text while the owner types, so a field can be empty. */
interface Form {
  weekOff: string;
  monthOff: string;
  weekendUp: string;
  kmPerDay: string;
  kmPrice: string;
  seasons: { name: string; from: string; to: string; up: string }[];
  extras: Record<string, { price: string; per: Per }>;
}

const text = (n: number) => (n ? String(n) : '');
const formOf = (r: PriceRules): Form => ({
  weekOff: text(r.weekOff),
  monthOff: text(r.monthOff),
  weekendUp: text(r.weekendUp),
  kmPerDay: text(r.kmPerDay),
  kmPrice: text(r.kmPrice),
  seasons: r.seasons.map((s) => ({ ...s, up: String(s.up) })),
  extras: Object.fromEntries(OFFERED.map((k) => [k, { price: text(r.extras[k]?.price ?? 0), per: r.extras[k]?.per ?? (k === 'CHILD_SEAT' || k === 'SECOND_DRIVER' ? 'DAY' : 'ONCE') }])),
});
const rulesOf = (f: Form): PriceRules =>
  readRules({
    ...f,
    seasons: f.seasons.map((s) => ({ ...s, up: Number(s.up) })),
    extras: Object.fromEntries(Object.entries(f.extras).map(([k, e]) => [k, { price: Number(e.price), per: e.per }])),
  });

function Percent({ label, help, value, sign, onChange }: { label: string; help: string; value: string; sign: '−' | '+'; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 py-4">
      <span>
        <span className="block font-medium text-foreground">{label}</span>
        <span className="block text-sm text-text-muted">{help}</span>
      </span>
      <span className="flex h-12 w-32 shrink-0 items-center gap-1 rounded-xl border border-hairline bg-surface px-3 text-text-muted focus-within:border-primary" dir="ltr">
        <span aria-hidden>{sign}</span>
        <input value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" placeholder="0" className="w-full min-w-0 bg-transparent text-end text-lg font-semibold text-foreground outline-none placeholder:font-normal placeholder:text-text-faint" />
        <span aria-hidden>%</span>
      </span>
    </label>
  );
}

/** "07-01": a day and a month, without a year. */
function DayOfYear({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const locale = useLocale();
  const months = useMemo(() => {
    const f = new Intl.DateTimeFormat(isLocale(locale) ? localeToBcp47[locale] : 'fr-MA', { month: 'long', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => f.format(new Date(Date.UTC(2026, i, 15))));
  }, [locale]);
  const [month, day] = value.split('-');
  const last = new Date(Date.UTC(2028, Number(month), 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <div>
      <p className="mb-1.5 text-sm text-text-muted">{label}</p>
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2">
        <select aria-label={label} value={day} onChange={(e) => onChange(`${month}-${e.target.value}`)} className={cn(input, 'px-3')}>
          {Array.from({ length: last }, (_, i) => <option key={i} value={pad(i + 1)}>{i + 1}</option>)}
        </select>
        <select aria-label={label} value={month} onChange={(e) => onChange(`${e.target.value}-${pad(Math.min(Number(day), new Date(Date.UTC(2028, Number(e.target.value), 0)).getUTCDate()))}`)} className={cn(input, 'px-3 first-letter:uppercase')}>
          {months.map((m, i) => <option key={m} value={pad(i + 1)}>{m}</option>)}
        </select>
      </div>
    </div>
  );
}

export default function PricesPage() {
  const tx = useTx();
  const format = useFormatter();
  const { showToast } = useToast();
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState(NO_RULES);
  const [cars, setCars] = useState<FleetCar[]>([]);
  const [carId, setCarId] = useState('');
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [prices, fleet] = await Promise.all([api.get('/prices'), api.get<FleetCar[]>('/cars')]);
      const rules = readRules(prices.data);
      setSaved(rules);
      setForm(formOf(rules));
      setCars(Array.isArray(fleet.data) ? fleet.data : []);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const rules = useMemo(() => (form ? rulesOf(form) : NO_RULES), [form]);
  if (failed)
    return (
      <Card className="py-14 text-center">
        <p className="font-semibold">{tx('This page could not load')}</p>
        <Button variant="outline" className="mt-4" onClick={load}>{tx('Try again')}</Button>
      </Card>
    );
  if (!form) return <div className="space-y-6" aria-busy><Skeleton className="h-16 w-72 rounded-xl" /><Skeleton className="h-64 rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /></div>;

  const set = (part: Partial<Form>) => setForm({ ...form, ...part });
  const season = (i: number, part: Partial<Form['seasons'][number]>) => set({ seasons: form.seasons.map((s, n) => (n === i ? { ...s, ...part } : s)) });
  const extra = (k: ExtraKind, part: Partial<Form['extras'][string]>) => set({ extras: { ...form.extras, [k]: { ...form.extras[k], ...part } } });
  const changed = JSON.stringify(rules) !== JSON.stringify(saved);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.seasons.some((s) => !Number(s.up))) {
      showToast('danger', tx('Something is missing'), tx('Write the % of each season, or delete the season.'));
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.patch('/prices', rules);
      const next = readRules(data);
      setSaved(next);
      setForm(formOf(next));
      showToast('success', tx('Prices saved'), tx('New bookings and your website use them now.'));
    } catch {
      showToast('danger', tx('Not saved'), tx('Check your internet and try again.'));
    } finally {
      setSaving(false);
    }
  };

  const car = cars.find((c) => c.id === carId) ?? cars[0];
  const first = addDays(todayIso(), 1);
  const year = Number(first.slice(0, 4));
  const busy = form.seasons.find((s) => Number(s.up));
  const busyFrom = busy ? (`${year}-${busy.from}` >= first ? `${year}-${busy.from}` : `${year + 1}-${busy.from}`) : null;
  const examples: [string, string, number][] = [
    [tx('3 days'), first, 3],
    [tx('1 week'), first, 7],
    [tx('1 month'), first, 30],
    ...(busyFrom ? [[`${tx('3 days')}, ${busy!.name || tx('Season')}`, busyFrom, 3] as [string, string, number]] : []),
  ];

  return (
    <form onSubmit={save} className="space-y-8 pb-24">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{tx('Prices and extras')}</h1>
        <p className="mt-1.5 text-sm text-text-muted">{tx('You write the price of one day on each car. CarHub does the rest, in every booking and on your website.')}</p>
      </header>

      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-8">
          <Card>
            <h2 className="text-lg font-semibold tracking-tight">{tx('Long rentals cost less')}</h2>
            <div className="mt-2 divide-y divide-hairline">
              <Percent sign="−" label={tx('1 week or more')} help={tx('From 7 days')} value={form.weekOff} onChange={(weekOff) => set({ weekOff })} />
              <Percent sign="−" label={tx('1 month or more')} help={tx('From 30 days')} value={form.monthOff} onChange={(monthOff) => set({ monthOff })} />
            </div>
          </Card>

          <Card>
            <h2 className="text-lg font-semibold tracking-tight">{tx('Busy days cost more')}</h2>
            <div className="mt-2 divide-y divide-hairline">
              <Percent sign="+" label={tx('Weekend')} help={tx('Saturday and Sunday')} value={form.weekendUp} onChange={(weekendUp) => set({ weekendUp })} />
              {form.seasons.map((s, i) => (
                <div key={i} className="space-y-4 py-5">
                  <div className="flex items-end gap-3">
                    <label className="min-w-0 flex-1 text-sm text-text-muted">
                      {tx('Name of the season')}
                      <input value={s.name} onChange={(e) => season(i, { name: e.target.value })} maxLength={40} placeholder={tx('Summer')} className={cn(input, 'mt-1.5')} />
                    </label>
                    <label className="w-28 shrink-0 text-sm text-text-muted">
                      {tx('More or less')}
                      <span className="mt-1.5 flex h-12 items-center gap-1 rounded-xl border border-hairline bg-surface px-3 focus-within:border-primary" dir="ltr">
                        <input value={s.up} onChange={(e) => season(i, { up: e.target.value.replace(/[^\d-]/g, '').slice(0, 4) })} placeholder="20" className="w-full min-w-0 bg-transparent text-end text-lg font-semibold text-foreground outline-none placeholder:font-normal placeholder:text-text-faint" />%
                      </span>
                    </label>
                    <Button type="button" variant="ghost" onClick={() => set({ seasons: form.seasons.filter((_, n) => n !== i) })} aria-label={`${tx('Delete')}: ${s.name || tx('Season')}`}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <DayOfYear label={tx('First day')} value={s.from} onChange={(from) => season(i, { from })} />
                    <DayOfYear label={tx('Last day')} value={s.to} onChange={(to) => season(i, { to })} />
                  </div>
                </div>
              ))}
            </div>
            {form.seasons.length < 8 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {!form.seasons.some((s) => s.from === '07-01') && <Button type="button" variant="outline" onClick={() => set({ seasons: [...form.seasons, { name: tx('Summer'), from: '07-01', to: '08-31', up: '20' }] })}><Plus className="h-4 w-4" />{tx('Summer (July and August)')}</Button>}
                <Button type="button" variant="outline" onClick={() => set({ seasons: [...form.seasons, { name: '', from: '12-20', to: '01-05', up: '' }] })}><Plus className="h-4 w-4" />{tx('Another season')}</Button>
              </div>
            )}
          </Card>

          <Card>
            <h2 className="text-lg font-semibold tracking-tight">{tx('Kilometers')}</h2>
            <p className="mt-1 text-sm text-text-muted">{tx('Empty: the client drives without a limit. With a limit, CarHub counts the extra kilometers when the car comes back.')}</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">{tx('Kilometers included per day')}<input value={form.kmPerDay} onChange={(e) => set({ kmPerDay: e.target.value.replace(/\D/g, '') })} inputMode="numeric" placeholder={tx('No limit')} className={cn(input, 'mt-1.5')} /></label>
              <label className="text-sm font-medium">{tx('Price of one more kilometer (MAD)')}<input value={form.kmPrice} onChange={(e) => set({ kmPrice: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') })} inputMode="decimal" placeholder="1.5" className={cn(input, 'mt-1.5')} /></label>
            </div>
          </Card>

          <Card>
            <h2 className="text-lg font-semibold tracking-tight">{tx('Extras')}</h2>
            <p className="mt-1 text-sm text-text-muted">{tx('Clients can tick them on your website. Empty: you do not offer it.')}</p>
            <ul className="mt-3 divide-y divide-hairline">
              {OFFERED.map((k) => (
                <li key={k} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4">
                  <p className="font-medium text-foreground">{tx(EXTRA_WORD[k])}</p>
                  <div className="flex gap-2">
                    <span className="flex h-12 w-36 items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 text-sm text-text-muted focus-within:border-primary" dir="ltr">
                      <input aria-label={`${tx(EXTRA_WORD[k])}, MAD`} value={form.extras[k].price} onChange={(e) => extra(k, { price: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') })} inputMode="decimal" placeholder="0" className="w-full min-w-0 bg-transparent text-end text-lg font-semibold text-foreground outline-none placeholder:font-normal placeholder:text-text-faint" />MAD
                    </span>
                    <select aria-label={`${tx(EXTRA_WORD[k])}, ${tx('how it is counted')}`} value={form.extras[k].per} onChange={(e) => extra(k, { per: e.target.value as Per })} className={cn(input, 'w-36 px-3 text-sm')}>
                      <option value="DAY">{tx('per day')}</option>
                      <option value="ONCE">{tx('one time')}</option>
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card className="xl:sticky xl:top-6">
          <h2 className="text-lg font-semibold tracking-tight">{tx('What the client pays')}</h2>
          {!car ? (
            <p className="mt-2 text-sm text-text-muted">{tx('Add a car to see an example.')}</p>
          ) : (
            <>
              <select aria-label={tx('Car')} value={car.id} onChange={(e) => setCarId(e.target.value)} className={cn(input, 'mt-4')}>
                {cars.map((c) => <option key={c.id} value={c.id}>{c.brand} {c.model}, {format.number(Number(c.pricePerDay))} MAD</option>)}
              </select>
              <dl className="mt-4 divide-y divide-hairline" aria-live="polite">
                {examples.map(([name, from, n]) => {
                  const q = quote(Number(car.pricePerDay), from, addDays(from, n), rules);
                  return (
                    <div key={name} className="flex items-center justify-between gap-3 py-3.5">
                      <dt className="text-sm text-text-muted">{name}</dt>
                      <dd className="text-end">
                        {q.total !== q.base && <span className="me-2 text-sm text-text-muted line-through">{format.number(q.base)}</span>}
                        <span className="text-lg font-semibold text-foreground">{format.number(q.total)} MAD</span>
                        <span className="block text-xs text-text-muted">{fill(tx('{price} MAD per day'), { price: format.number(Math.round(q.total / n)) })}</span>
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </>
          )}
        </Card>
      </div>

      <div className="sticky bottom-20 z-10 flex justify-end lg:bottom-6">
        {/* Only when there is something to save; otherwise it would cover the fields on a phone. */}
        {(changed || saving) && <Button type="submit" size="lg" isLoading={saving} className="shadow-soft">{tx('Save the prices')}</Button>}
      </div>
    </form>
  );
}
