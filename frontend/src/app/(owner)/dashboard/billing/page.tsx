"use client";

import { useRef, useState } from 'react';
import { useFormatter, useLocale } from 'next-intl';
import { AlertTriangle, CalendarCheck, Car, Check, Download, HardDrive, Mail, MessageCircle, ScanSearch, Users } from 'lucide-react';
import { InEveryPlan, MonthOrYear, PlanTable } from '@/components/PlanTable';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { space, type PlanInfo } from '@/lib/plans';
import { useFormat } from '@/lib/useFormat';
import { cn } from '@/lib/utils';
import { errorText } from '../website/types';
import { PayOrder } from './PayOrder';
import { useBilling, type Billing } from './useBilling';

function Used({ icon: Icon, label, used, limit, show = (n) => String(n) }: { icon: typeof Car; label: string; used: number; limit: number | null; show?: (n: number) => string }) {
  const tx = useTx();
  const share = limit ? Math.min(1, used / limit) : 0;
  const full = limit !== null && used >= limit;
  return (
    <li className="py-3.5">
      <div className="flex items-center justify-between gap-4 text-sm">
        <span className="flex items-center gap-2.5 text-foreground"><Icon className="h-4 w-4 text-text-muted" />{tx(label)}</span>
        <span className="tabular-nums text-text-muted"><b className="font-semibold text-foreground">{show(used)}</b> {limit === null ? '' : `/ ${show(limit)}`}</span>
      </div>
      {limit !== null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foreground/8">
          <div className={cn('h-full rounded-full', full ? 'bg-danger' : share >= 0.8 ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.max(share * 100, used ? 2 : 0)}%` }} />
        </div>
      )}
    </li>
  );
}

/** One sentence: what do I have, and until when? */
function Now({ data }: { data: Billing }) {
  const tx = useTx();
  const { date } = useFormat();
  const until = data.endsAt ? <b>{date(data.endsAt)}</b> : null;
  if (!data.salesOpen && data.status !== 'SUSPENDED') return <p>{tx('Everything is free for now, without limits. When the plans start, you get a free month first, and we tell you before.')}</p>;
  if (data.status === 'TRIAL') return <p>{tx('Your free trial runs until')} {until}. {tx('After that, choose a plan or stay on the free one. Nothing is deleted.')}</p>;
  if (data.status === 'PAST_DUE') return <p className="flex gap-2.5"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" /><span>{tx('The paid time is over. Everything still works until')} {until}. {tx('Then your agency moves to the free plan. Nothing is deleted.')}</span></p>;
  if (data.status === 'SUSPENDED' || data.status === 'CANCELED') return <p>{tx('Your agency is paused.')} {tx('Write to support@carhub.codes and we help you.')}</p>;
  if (data.priceMonthly === 0) return <p>{tx('You are on the free plan, for as long as you want.')}</p>;
  if (!until) return <p>{tx('Your plan has no end.')}</p>;
  return <p>{tx('Paid until')} {until}. {data.cancelAtEnd && tx('Then your agency moves to the free plan. Nothing is deleted.')}</p>;
}

export default function BillingPage() {
  const tx = useTx();
  const format = useFormatter();
  const locale = useLocale();
  const { money, date } = useFormat();
  const { can } = useAuth();
  const { showToast } = useToast();
  const { data, setData, failed, load } = useBilling();
  const [months, setMonths] = useState<1 | 12>(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const mayPay = can('billing.manage');

  if (failed)
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
        <p className="font-semibold">{tx('Connection problem')}</p>
        <Button variant="outline" onClick={load}>{tx('Try again')}</Button>
      </div>
    );
  if (!data) return <div className="space-y-6" aria-busy><Skeleton className="h-14 w-72 rounded-xl" /><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;

  const run = async (key: string, ask: () => Promise<{ data: Billing }>, done?: string) => {
    setBusy(key);
    try {
      setData((await ask()).data);
      if (done) showToast('success', tx(done), '');
      top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return true;
    } catch (err) {
      const answer = (err as { response?: { data?: { code?: string; resource?: string; limit?: number; current?: number } } })?.response?.data;
      const small = answer?.code === 'PLAN_TOO_SMALL';
      showToast('danger', tx(small ? 'This plan is too small for your agency.' : 'It did not work'), small ? `${tx(answer.resource === 'cars' ? 'Cars' : 'People in the team')}: ${answer.current} / ${answer.limit}` : tx(errorText(err, 'Check your internet and try again.')));
      return false;
    } finally {
      setBusy(null);
    }
  };
  const order = (plan: PlanInfo) => run(plan.key, () => api.post<Billing>('/agency/billing/orders', { planKey: plan.key, months }));
  const pdf = async (id: string, number: string) => {
    setBusy(id);
    try {
      const { data: blob } = await api.get<Blob>(`/agency/billing/invoices/${id}/pdf`, { responseType: 'blob', timeout: 60_000 });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${number}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch {
      showToast('danger', tx('It did not work'), tx('Check your internet and try again.'));
    } finally {
      setBusy(null);
    }
  };

  const { usage: u, limits: l } = data;
  const paying = data.priceMonthly > 0 && data.status !== 'TRIAL';
  const action = (plan: PlanInfo) => {
    const mine = plan.key === data.planKey;
    if (!data.salesOpen) return mine ? <span className="flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"><Check className="h-4 w-4" />{tx('Your plan')}</span> : <span className="block min-h-11" />;
    if (plan.priceMonthly === 0) return mine ? <span className="flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"><Check className="h-4 w-4" />{tx('Your plan')}</span> : mayPay && !data.cancelAtEnd ? <Button variant="outline" className="w-full" onClick={() => setStopping(true)}>{tx('Choose')}</Button> : <span className="block min-h-11" />;
    if (!mayPay) return <span className="block min-h-11" />;
    return (
      <Button variant={mine || plan.key === 'PRO' ? 'primary' : 'outline'} className="w-full" disabled={data.order?.status === 'SENT'} isLoading={busy === plan.key} onClick={() => order(plan)}>
        {tx(mine && paying ? 'Pay the next time' : 'Choose')}
      </Button>
    );
  };

  return (
    <div ref={top} className="max-w-6xl scroll-mt-6 space-y-8 pb-20">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{tx('Plan and billing')}</h1>
        <p className="mt-1.5 text-sm text-text-muted">{tx('What your agency has, how much it uses, and how to pay.')}</p>
      </header>

      {data.order && data.salesOpen && <PayOrder data={data} onChange={setData} mayPay={mayPay} />}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Card>
          <p className="text-sm text-text-muted">{tx('Your plan')}</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-foreground">{data.planKey === 'BETA' ? tx('Everything, free') : data.planName}</p>
          {paying && <p className="mt-1 text-sm text-text-muted">{money(data.priceMonthly)} / {tx('month')}</p>}
          <div className="mt-4 text-base leading-relaxed text-foreground"><Now data={data} /></div>
          {data.cancelAtEnd && mayPay && <Button variant="outline" className="mt-5" isLoading={busy === 'keep'} onClick={() => run('keep', () => api.post<Billing>('/agency/billing/stop', { stop: false }), 'Your plan goes on')}>{tx('Keep my plan')}</Button>}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold text-foreground">{tx('What you use')}</h2>
          <ul className="mt-2 divide-y divide-hairline">
            <Used icon={Car} label="Cars" used={u.cars} limit={l.maxCars} />
            <Used icon={Users} label="People in the team" used={u.staff} limit={l.maxStaff} />
            <Used icon={CalendarCheck} label="Bookings this month" used={u.bookingsThisMonth} limit={l.maxBookingsPerMonth} />
            <Used icon={Mail} label="Automatic emails this month" used={u.emails} limit={l.maxEmails} />
            <Used icon={HardDrive} label="Space for photos, videos and papers" used={u.storageMb} limit={l.maxStorageMb} show={(n) => space(n, locale)} />
            {!data.soon.whatsapp && <Used icon={MessageCircle} label="Automatic WhatsApp messages this month" used={u.whatsapp} limit={l.maxWhatsapp} />}
            {!data.soon.ai && <Used icon={ScanSearch} label="Photos checked by AI this month" used={u.ai} limit={l.maxAi} />}
          </ul>
        </Card>
      </div>

      <section>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">{tx(data.salesOpen ? 'Choose a plan' : 'The plans, for later')}</h2>
            <p className="mt-1 text-sm text-text-muted">{tx(data.salesOpen ? 'You pay by bank transfer. Days you already paid are never lost.' : 'Nobody pays now. These are the prices for later.')}</p>
          </div>
          <MonthOrYear months={months} onChange={setMonths} />
        </div>
        <div className="lg:rounded-2xl lg:border lg:border-hairline lg:bg-surface lg:p-6">
          <PlanTable plans={data.plans} soon={data.soon} months={months} current={data.planKey} action={action} />
        </div>
        <InEveryPlan />
      </section>

      {data.invoices.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">{tx('Invoices')}</h2>
          <ul className="mt-4 divide-y divide-hairline rounded-2xl border border-hairline bg-surface">
            {data.invoices.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3.5">
                <span className="min-w-0 flex-1 basis-48">
                  <bdi dir="ltr" className="block font-semibold text-foreground">{i.number}</bdi>
                  <span className="block text-sm text-text-muted">{i.plan ? `${i.plan.name}, ${tx(i.months === 12 ? '1 year' : '1 month')}` : i.note}{i.periodEnd && ` (${tx('until')} ${date(i.periodEnd)})`}</span>
                </span>
                <span className="text-sm text-text-muted">{date(i.paidAt ?? i.issuedAt)}</span>
                <span className="font-semibold tabular-nums text-foreground">{format.number(i.amount)} {i.currency}</span>
                {i.status === 'PAID' ? <Button variant="ghost" size="sm" isLoading={busy === i.id} onClick={() => pdf(i.id, i.number)}><Download className="h-4 w-4" />PDF</Button> : <span className="text-sm font-medium text-warning">{tx('To pay')}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal isOpen={stopping} onClose={() => setStopping(false)} size="sm" title={tx('Go to the free plan?')}>
        <p className="text-base text-foreground">{tx(paying ? 'You keep everything until the last paid day. Then the limits of the free plan start.' : 'The limits of the free plan start now.')}</p>
        <p className="mt-2 text-sm text-text-muted">{tx('Your cars, clients and bookings stay. You only cannot add new ones above the limit.')}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setStopping(false)}>{tx('Cancel')}</Button>
          <Button isLoading={busy === 'stop'} onClick={async () => { if (await run('stop', () => api.post<Billing>('/agency/billing/stop', { stop: true }), 'Saved')) setStopping(false); }}>{tx('Go to free')}</Button>
        </div>
      </Modal>
    </div>
  );
}
