"use client";

import { useCallback, useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { Check, Download, FileImage, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { priceOf, space, type PlanInfo, type Soon } from '@/lib/plans';
import { useFormat } from '@/lib/useFormat';
import type { Order } from '../../../(owner)/dashboard/billing/useBilling';
import { errorText } from '../../../(owner)/dashboard/website/types';

const BANK = ['bankHolder', 'bankName', 'bankRib', 'bankIban', 'bankSwift'] as const;
const COMPANY = ['companyName', 'companyAddress', 'companyIce', 'companyPhone'] as const;
type Field = (typeof BANK)[number] | (typeof COMPANY)[number];
const LABEL: Record<Field, string> = {
  bankHolder: 'Name on the account',
  bankName: 'Bank',
  bankRib: 'RIB (24 digits)',
  bankIban: 'IBAN (if you have one)',
  bankSwift: 'SWIFT (if you have one)',
  companyName: 'Your name or company, on the invoice',
  companyAddress: 'Address',
  companyIce: 'ICE',
  companyPhone: 'Phone',
};

interface Desk {
  settings: Record<Field, string | null> & { salesOpen: boolean; openedAt: string | null; trialDays: number; vatRate: number; ready: boolean };
  plans: (PlanInfo & { _count: { subscriptions: number } })[];
  betaAgencies: number;
  orders: (Order & { createdAt: string; agency: { id: string; name: string; city: string; businessPhone: string | null; contactEmail: string } })[];
  soon: Soon;
}

/** Before money comes in, these must be ready. CarHub cannot see them, so the person ticks them. */
const BEFORE = [
  'Vercel is on a paid plan (the free one does not allow a business)',
  'Supabase is on a paid plan (the free one goes to sleep and has no copies)',
  'You can make legal invoices (for example as auto-entrepreneur)',
  'A lawyer read the terms of CarHub',
];
const input = 'h-12 w-full rounded-xl border border-hairline bg-surface px-4 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

const LIMITS = [
  ['maxCars', 'Cars'],
  ['maxStaff', 'People in the team'],
  ['maxBookingsPerMonth', 'Bookings each month'],
  ['maxEmails', 'Automatic emails each month'],
  ['maxWhatsapp', 'Automatic WhatsApp messages each month'],
  ['maxAi', 'Photos checked by AI each month'],
  ['maxStorageMb', 'Space (MB)'],
] as const;

export default function PaymentsPage() {
  const tx = useTx();
  const locale = useLocale();
  const format = useFormatter();
  const { money, date } = useFormat();
  const { showToast } = useToast();
  const [desk, setDesk] = useState<Desk | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<Record<Field, string> | null>(null);
  const [vat, setVat] = useState(0);
  const [ticks, setTicks] = useState<string[]>([]);
  const [plan, setPlan] = useState<Desk['plans'][number] | null>(null);
  const [refusing, setRefusing] = useState<Desk['orders'][number] | null>(null);
  const [note, setNote] = useState('');

  const take = useCallback((data: Desk) => {
    setDesk(data);
    setForm(Object.fromEntries([...BANK, ...COMPANY].map((k) => [k, data.settings[k] ?? ''])) as Record<Field, string>);
    setVat(data.settings.vatRate);
  }, []);
  const load = useCallback(() => {
    api.get<Desk>('/saas-admin/billing').then(({ data }) => { take(data); setFailed(false); }, () => setFailed(true));
  }, [take]);
  useEffect(load, [load]);

  if (failed) return <div className="space-y-4"><h1 className="text-3xl font-semibold tracking-tight text-foreground">{tx('Payments')}</h1><p className="text-text-muted">{tx('Connection problem. Check your internet and try again.')}</p><Button onClick={load}>{tx('Try again')}</Button></div>;
  if (!desk || !form) return <div className="space-y-6" aria-busy><Skeleton className="h-12 w-60 rounded-xl" /><Skeleton className="h-44 rounded-2xl" /><Skeleton className="h-80 rounded-2xl" /></div>;

  const run = async (key: string, ask: () => Promise<{ data: Desk }>, done: string) => {
    setBusy(key);
    try {
      take((await ask()).data);
      showToast('success', tx(done), '');
      return true;
    } catch (err) {
      showToast('danger', tx('It did not work'), tx(errorText(err, 'Check your internet and try again.')));
      return false;
    } finally {
      setBusy(null);
    }
  };
  const open = async (path: string, name?: string) => {
    setBusy(path);
    try {
      if (name) {
        const { data } = await api.get<Blob>(path, { responseType: 'blob', timeout: 60_000 });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(data);
        a.download = name;
        a.click();
      } else window.open((await api.get<{ url: string }>(path)).data.url, '_blank', 'noopener');
    } catch {
      showToast('danger', tx('It did not work'), tx('Try again in one minute.'));
    } finally {
      setBusy(null);
    }
  };

  const { settings: s } = desk;
  const waiting = desk.orders.filter((o) => o.status === 'SENT');
  const ordered = desk.orders.filter((o) => o.status === 'ISSUED');
  const paid = desk.orders.filter((o) => o.status === 'PAID');
  const changed = [...BANK, ...COMPANY].some((k) => form[k].trim() !== (s[k] ?? '')) || vat !== s.vatRate;
  const what = (o: Order) => `${o.plan?.name ?? ''}, ${tx(o.months === 12 ? '1 year' : '1 month')}`;
  const field = (k: Field) => (
    <label key={k} className="block text-sm font-medium text-foreground">
      {tx(LABEL[k])}
      <input value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} maxLength={k === 'companyAddress' ? 200 : 100} autoComplete="off" dir={k === 'bankRib' || k === 'bankIban' || k === 'bankSwift' || k === 'companyIce' || k === 'companyPhone' ? 'ltr' : undefined} className={`${input} mt-1.5`} />
    </label>
  );

  return (
    <div className="max-w-6xl space-y-10 pb-20">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">{tx('Payments')}</h1>
        <p className="mt-1 text-base text-text-muted">{tx('The agencies pay you by bank transfer. You look at your bank account and say when the money is there.')}</p>
      </header>

      <section>
        <h2 className="text-xl font-semibold text-foreground">{tx('To check')} {waiting.length > 0 && <span className="text-text-muted">({waiting.length})</span>}</h2>
        {waiting.length === 0 ? (
          <p className="mt-4 flex items-center gap-2.5 rounded-2xl border border-hairline px-5 py-6 text-base text-foreground"><Check className="h-5 w-5 text-success" />{tx('No payment is waiting.')}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {waiting.map((o) => (
              <li key={o.id} className="rounded-2xl border border-primary/40 bg-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-lg font-semibold text-foreground">{o.agency.name}</p>
                    <p className="text-sm text-text-muted">{what(o)}{o.agency.businessPhone && <>, <bdi dir="ltr">{o.agency.businessPhone}</bdi></>}</p>
                  </div>
                  <div className="text-end">
                    <p className="text-2xl font-semibold tabular-nums text-foreground">{money(o.amount)}</p>
                    <p className="text-sm text-text-muted">{tx('Reference:')} <bdi dir="ltr" className="font-semibold text-foreground">{o.reference}</bdi></p>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button isLoading={busy === o.id} onClick={() => run(o.id, () => api.post<Desk>(`/saas-admin/billing/orders/${o.id}/accept`, undefined, { timeout: 60_000 }), 'The plan is active')}><Check className="h-4 w-4" />{tx('The money arrived')}</Button>
                  <Button variant="outline" onClick={() => { setNote(''); setRefusing(o); }}><X className="h-4 w-4" />{tx('I do not find it')}</Button>
                  {o.hasProof && <Button variant="ghost" isLoading={busy === `/saas-admin/billing/orders/${o.id}/proof`} onClick={() => open(`/saas-admin/billing/orders/${o.id}/proof`)}><FileImage className="h-4 w-4" />{tx('See the proof')}</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {ordered.length > 0 && (
          <div className="mt-6">
            <h3 className="text-base font-semibold text-foreground">{tx('Ordered, not paid yet')}</h3>
            <ul className="mt-2 divide-y divide-hairline">
              {ordered.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 text-sm">
                  <span className="min-w-0 flex-1 basis-56"><b className="font-semibold text-foreground">{o.agency.name}</b> <span className="text-text-muted">{what(o)}, <bdi dir="ltr">{o.reference}</bdi>, {date(o.createdAt)}</span></span>
                  <span className="font-semibold tabular-nums text-foreground">{money(o.amount)}</span>
                  <Button variant="ghost" size="sm" isLoading={busy === o.id} onClick={() => run(o.id, () => api.post<Desk>(`/saas-admin/billing/orders/${o.id}/accept`, undefined, { timeout: 60_000 }), 'The plan is active')}>{tx('The money arrived')}</Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <h2 className="text-lg font-semibold text-foreground">{tx('Where agencies send the money')}</h2>
          <p className="mt-1 text-sm text-text-muted">{tx('Agencies see this only when they order a plan. Write it yourself and check it twice.')}</p>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">{BANK.map(field)}</div>
          <h3 className="mt-8 text-base font-semibold text-foreground">{tx('On the invoice')}</h3>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            {COMPANY.map(field)}
            <label className="block text-sm font-medium text-foreground">
              {tx('VAT')}
              <select value={vat} onChange={(e) => setVat(Number(e.target.value))} className={`${input} mt-1.5`}>
                <option value={0}>{tx('No VAT')}</option>
                <option value={20}>{tx('20%, included in the price')}</option>
              </select>
            </label>
          </div>
          <Button className="mt-6" disabled={!changed} isLoading={busy === 'save'} onClick={() => run('save', () => api.put<Desk>('/saas-admin/billing/settings', { ...form, vatRate: vat }), 'Saved')}>{tx('Save')}</Button>
        </Card>

        <Card className={s.salesOpen ? '!border-success/40' : undefined}>
          <h2 className="text-lg font-semibold text-foreground">{tx(s.salesOpen ? 'The plans are for sale' : 'Start selling the plans')}</h2>
          {s.salesOpen ? (
            <>
              <p className="mt-2 text-base text-foreground">{tx('New agencies get a free trial of Pro, then they choose a plan or stay on the free one.')} ({s.trialDays} {tx('days')})</p>
              <Button variant="outline" className="mt-5" isLoading={busy === 'open'} onClick={() => run('open', () => api.post<Desk>('/saas-admin/billing/open', { open: false }), 'The sales are stopped')}>{tx('Stop the sales')}</Button>
              <p className="mt-3 text-sm text-text-muted">{tx('While the sales are stopped, nobody can order and nobody loses a plan.')}</p>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm text-text-muted">{tx('Now everything is free for everybody. When you start, the agencies that are here get one free month of Pro and an email. Then they choose.')}</p>
              <p className="mt-2 text-sm text-text-muted">{tx('Agencies that will get this email:')} <b className="text-foreground">{desk.betaAgencies}</b></p>
              <fieldset className="mt-5 space-y-3">
                <legend className="mb-2 text-sm font-semibold text-foreground">{tx('First, be sure of this:')}</legend>
                {BEFORE.map((b) => (
                  <label key={b} className="flex cursor-pointer items-start gap-3 text-sm text-foreground">
                    <input type="checkbox" checked={ticks.includes(b)} onChange={() => setTicks((l) => (l.includes(b) ? l.filter((x) => x !== b) : [...l, b]))} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
                    {tx(b)}
                  </label>
                ))}
              </fieldset>
              <Button className="mt-6 w-full" disabled={!s.ready || changed || ticks.length < BEFORE.length} isLoading={busy === 'open'} onClick={() => run('open', () => api.post<Desk>('/saas-admin/billing/open', { open: true }, { timeout: 120_000 }), 'The plans are for sale')}>{tx('Start selling')}</Button>
              {!s.ready && <p className="mt-2 text-sm text-text-muted">{tx('Write your bank details first.')}</p>}
            </>
          )}
        </Card>
      </section>

      <section>
        <h2 className="text-xl font-semibold text-foreground">{tx('Plans and prices')}</h2>
        <p className="mt-1 text-sm text-text-muted">{tx('A new price counts for the next orders. Orders that are already open keep their price.')}</p>
        <div className="mt-4 overflow-x-auto rounded-2xl border border-hairline bg-surface">
          <table className="w-full min-w-[56rem] text-sm">
            <thead>
              <tr className="border-b border-hairline text-text-muted">
                {['Plan', 'Price', 'Cars', 'Team', 'Bookings', 'Emails', 'WhatsApp', 'AI', 'Space', 'Agencies', ''].map((h, i) => <th key={h || 'edit'} className={`px-4 py-3 font-medium ${i ? 'text-end' : 'text-start'}`}>{h && tx(h)}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {desk.plans.map((p) => (
                <tr key={p.key} className="tabular-nums text-foreground">
                  <td className="px-4 py-3 font-semibold">{p.name}</td>
                  <td className="px-4 py-3 text-end">{format.number(p.priceMonthly)}</td>
                  {([p.maxCars, p.maxStaff, p.maxBookingsPerMonth, p.maxEmails, p.maxWhatsapp, p.maxAi] as const).map((v, i) => <td key={i} className="px-4 py-3 text-end">{v === null ? '∞' : format.number(v)}</td>)}
                  <td className="px-4 py-3 text-end">{p.maxStorageMb === null ? '∞' : space(p.maxStorageMb, locale)}</td>
                  <td className="px-4 py-3 text-end">{p._count.subscriptions}</td>
                  <td className="px-2 py-2 text-end"><button type="button" onClick={() => setPlan(p)} aria-label={`${tx('Change')} ${p.name}`} className="rounded-lg p-2.5 text-text-muted hover:bg-surface-raised hover:text-foreground"><Pencil className="h-4 w-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(desk.soon.whatsapp || desk.soon.ai) && <p className="mt-3 text-sm text-text-muted">{tx('WhatsApp and AI are shown as “coming soon” until their services are connected.')}</p>}
      </section>

      {paid.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold text-foreground">{tx('Paid')}</h2>
          <ul className="mt-4 divide-y divide-hairline rounded-2xl border border-hairline bg-surface">
            {paid.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1 basis-56"><b className="font-semibold text-foreground">{o.agency.name}</b> <span className="text-text-muted">{what(o)}, <bdi dir="ltr">{o.number}</bdi></span></span>
                <span className="text-text-muted">{date(o.paidAt ?? o.createdAt)}</span>
                <span className="font-semibold tabular-nums text-foreground">{money(o.amount)}</span>
                <Button variant="ghost" size="sm" isLoading={busy === `/saas-admin/billing/invoices/${o.id}/pdf`} onClick={() => open(`/saas-admin/billing/invoices/${o.id}/pdf`, `${o.number}.pdf`)}><Download className="h-4 w-4" />PDF</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal isOpen={!!refusing} onClose={() => setRefusing(null)} size="sm" title={tx('You do not find the money?')}>
        <p className="text-base text-foreground">{tx('The agency gets an email and can send the proof again. Its plan does not change.')}</p>
        <label className="mt-4 block text-sm font-medium text-foreground">
          {tx('Your message (you can leave it empty)')}
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} className={`${input} mt-1.5 h-auto py-3`} />
        </label>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRefusing(null)}>{tx('Cancel')}</Button>
          <Button isLoading={busy === 'refuse'} onClick={async () => { if (refusing && (await run('refuse', () => api.post<Desk>(`/saas-admin/billing/orders/${refusing.id}/refuse`, { note: note.trim() || undefined }), 'The agency was told'))) setRefusing(null); }}>{tx('Tell the agency')}</Button>
        </div>
      </Modal>

      {plan && <PlanForm key={plan.key} plan={plan} busy={busy === 'plan'} onClose={() => setPlan(null)} onSave={async (body) => { if (await run('plan', () => api.patch<Desk>(`/saas-admin/billing/plans/${plan.key}`, body), 'Saved')) setPlan(null); }} />}
    </div>
  );
}

function PlanForm({ plan, busy, onClose, onSave }: { plan: PlanInfo; busy: boolean; onClose: () => void; onSave: (body: object) => void }) {
  const tx = useTx();
  const [price, setPrice] = useState(String(plan.priceMonthly));
  const [values, setValues] = useState<Record<string, string>>(Object.fromEntries(LIMITS.map(([k]) => [k, plan[k] === null ? '' : String(plan[k])])));
  const number = (text: string) => (text.trim() === '' ? null : Math.max(0, Math.round(Number(text))));
  return (
    <Modal isOpen onClose={onClose} title={plan.name} description={tx('An empty box means: no limit.')}>
      <form onSubmit={(e) => { e.preventDefault(); onSave({ ...(plan.key === 'FREE' ? {} : { priceMonthly: Number(price) }), ...Object.fromEntries(LIMITS.map(([k]) => [k, number(values[k])])) }); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          {plan.key !== 'FREE' && (
            <label className="block text-sm font-medium text-foreground sm:col-span-2">
              {tx('Price for one month (MAD)')}
              <input required type="number" min={1} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className={`${input} mt-1.5`} />
              <span className="mt-1.5 block font-normal text-text-muted">{tx('One year:')} {priceOf(Number(price) || 0, 12)} MAD</span>
            </label>
          )}
          {LIMITS.map(([k, label]) => (
            <label key={k} className="block text-sm font-medium text-foreground">
              {tx(label)}
              <input type="number" min={k === 'maxStaff' ? 1 : 0} value={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.value })} placeholder={tx('No limit')} className={`${input} mt-1.5`} />
            </label>
          ))}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>{tx('Cancel')}</Button>
          <Button type="submit" isLoading={busy}>{tx('Save')}</Button>
        </div>
      </form>
    </Modal>
  );
}
