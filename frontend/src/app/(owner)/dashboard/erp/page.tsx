"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { AlertTriangle, ArrowRight, CheckCircle2, Download, Lightbulb, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { AreaChart, ChartCard, ColumnChart, RankBars, type ChartPoint } from '@/components/charts';
import { useToast } from '@/lib/contexts/ToastContext';
import { downloadExcel } from '@/lib/excel';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import { CATEGORY_LABEL } from '../finance/categories';
import { useErpData } from './useErpData';

const ADVICE: Record<string, { text: string; button: string; href: string }> = {
  EXPAND_FLEET: { text: 'Your fleet is almost full. Think about adding cars.', button: 'See the cars', href: '/dashboard/fleet' },
  BOOST_MARKETING: { text: 'Several cars are waiting for clients. A small offer could help.', button: 'See waiting clients', href: '/dashboard/waitlist' },
  OPTIMIZE_PRICING: { text: 'Your fleet is well used. Check your prices before the busy season.', button: 'See the cars', href: '/dashboard/fleet' },
};

const PAPER_WORD: Record<string, string> = {
  INSURANCE: 'Insurance',
  'TECHNICAL INSPECTION': 'Technical inspection',
  VIGNETTE: 'Tax sticker',
  'CARTE GRISE': 'Registration card',
};

/** The server sends short English sentences; say them in the reader's words. */
function attentionText(msg: string, tx: (text: string) => string): string {
  let m = msg.match(/^([A-Z ]+) expir(ed|ing soon) on (.+)$/);
  if (m) return `${m[3]}: ${tx(PAPER_WORD[m[1]] ?? m[1])}, ${tx(m[2] === 'ed' ? 'expired' : 'ends soon')}`;
  m = msg.match(/^(.+) overdue for service at (.+)$/);
  if (m) return `${m[1]}: ${tx('service is due')} (${m[2]})`;
  m = msg.match(/^Unpaid invoice (.+ MAD) from (.+)$/);
  if (m) return `${m[2]}: ${m[1]} ${tx('to pay')}`;
  return msg;
}

const FLOW_TEXT: Record<string, string> = {
  'Active & Confirmed Bookings': 'Rentals now and confirmed bookings',
  'Pending Payment Verifications': 'Payments waiting for your check',
  'Pending Expenses': 'Costs not paid yet',
};
function flowText(source: string, tx: (text: string) => string): string {
  if (FLOW_TEXT[source]) return tx(FLOW_TEXT[source]);
  let m = source.match(/^Recoverable Demand \((\d+) leads\)$/);
  if (m) return `${tx('Clients on the waiting list')} (${m[1]})`;
  m = source.match(/^Estimated Maintenance \((\d+) vehicles\)$/);
  if (m) return `${tx('Services to do soon')} (${m[1]} ${tx('cars')})`;
  return source;
}

function Tile({ label, value, unit, note, tone, strong }: { label: string; value: string; unit?: string; note?: string; tone?: 'good' | 'bad'; strong?: boolean }) {
  return (
    <div className="bg-surface p-5 sm:p-6">
      <p className="text-sm text-text-muted">{label}</p>
      <p className={cn('mt-1.5 font-semibold tracking-tight text-foreground', strong ? 'text-3xl' : 'text-2xl sm:text-3xl')}>
        {value} {unit && <span className="text-base font-normal text-text-muted">{unit}</span>}
      </p>
      {note && <p className={cn('mt-1.5 text-sm', tone === 'good' ? 'text-success' : tone === 'bad' ? 'text-danger' : 'text-text-muted')}>{note}</p>}
    </div>
  );
}

export default function MoneyOverviewPage() {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const locale = useLocale();
  const router = useRouter();
  const { showToast } = useToast();
  const { data, isLoading, error, refetch } = useErpData();
  const [mode, setMode] = useState<'both' | 'profit'>('both');

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-5 text-center">
        <AlertTriangle className="h-10 w-10 text-danger" />
        <div>
          <p className="text-lg font-semibold text-foreground">{tx('Connection problem')}</p>
          <p className="mt-1 text-sm text-text-muted">{tx('Please check your internet and try again.')}</p>
        </div>
        <Button variant="outline" onClick={refetch}><RefreshCw className="h-4 w-4" /> {tx('Try again')}</Button>
      </div>
    );
  }

  const money = (n: number) => format.number(Math.round(n));
  // A young agency has no numbers for the first months: start at the first real one.
  const first = data.monthlyData.findIndex((m) => m.revenue > 0 || m.expenses > 0);
  const months = data.monthlyData.slice(Math.min(Math.max(first, 0), data.monthlyData.length - 6));
  const now = data.monthlyData[data.monthlyData.length - 1];
  const profit = now.revenue - now.expenses;
  const totals = months.reduce((t, m) => ({ revenue: t.revenue + m.revenue, expenses: t.expenses + m.expenses }), { revenue: 0, expenses: 0 });

  const name = (key: string) => dates.monthShort(`${key}-15`);
  const both: ChartPoint[] = months.map((m) => ({
    label: name(m.key),
    title: dates.month(`${m.key}-15`),
    values: [m.revenue, m.expenses],
    note: `${tx('Profit')}: ${money(m.revenue - m.expenses)} MAD`,
  }));
  const gain: ChartPoint[] = months.map((m) => ({ label: name(m.key), title: dates.month(`${m.key}-15`), values: [Math.max(m.revenue - m.expenses, 0)], note: m.revenue < m.expenses ? `${tx('Loss')}: ${money(m.expenses - m.revenue)} MAD` : undefined }));
  const occupancy: ChartPoint[] = data.occupancy.map((d) => ({ label: dates.dayNumber(d.date), title: dates.long(d.date), values: [d.percent], note: `${d.carsOut} ${tx('cars with clients')}` }));
  const costs = data.costsByCategory.reduce((n, c) => n + c.amount, 0);
  const advice = ADVICE[data.advisor.action] ?? ADVICE.OPTIMIZE_PRICING;
  const inflow = data.forecast.inflows.filter((f) => f.amount > 0);
  const outflow = data.forecast.outflows.filter((f) => f.amount > 0);

  return (
    <div className="space-y-6 pb-10 lg:space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{tx('Money overview')}</h1>
          <p className="mt-1 text-sm text-text-muted">{tx('What comes in, what goes out, and what stays')}</p>
        </div>
        <Button
          variant="outline"
          onClick={() => {
            const cents = (n: number) => Math.round(n * 100) / 100;
            const months = data.monthlyData;
            const sum = (pick: (m: (typeof months)[number]) => number) => cents(months.reduce((n, m) => n + pick(m), 0));
            downloadExcel(`CarHub ${tx('Results by month')}`, [
              [tx('Month'), `${tx('Revenue')} (MAD)`, `${tx('Costs')} (MAD)`, `${tx('Profit')} (MAD)`],
              ...months.map((m) => [dates.month(`${m.key}-15`), cents(m.revenue), cents(m.expenses), cents(m.revenue - m.expenses)]),
              [tx('Total'), sum((m) => m.revenue), sum((m) => m.expenses), sum((m) => m.revenue - m.expenses)],
            ], { totals: 1, rtl: locale === 'ar' });
            showToast('success', tx('Results downloaded'), tx('Open the file in Excel or Google Sheets.'));
          }}
        >
          <Download className="h-4 w-4" />
          {tx('Download results')}
        </Button>
      </header>

      <section aria-label={tx('This month')} className="overflow-hidden rounded-2xl border border-hairline bg-hairline shadow-soft">
        <div className="grid gap-px sm:grid-cols-2 xl:grid-cols-4">
          <Tile label={`${tx('Money in')}, ${dates.month(`${now.key}-15`)}`} value={money(now.revenue)} unit="MAD" note={tx('Payments you received')} />
          <Tile label={`${tx('Costs')}, ${dates.month(`${now.key}-15`)}`} value={money(now.expenses)} unit="MAD" note={tx('Salaries, rent, repairs…')} />
          <Tile label={tx('Profit this month')} value={money(profit)} unit="MAD" tone={!now.revenue && !now.expenses ? undefined : profit >= 0 ? 'good' : 'bad'} note={!now.revenue && !now.expenses ? tx('Nothing yet this month') : profit >= 0 ? tx('You earn more than you spend') : tx('You spend more than you earn')} />
          <Tile label={tx('Days rented')} value={format.number(data.utilization.percent)} unit="%" note={tx('Average of all cars, last 30 days')} />
        </div>
      </section>

      <ChartCard
        empty={tx('Your money appears here with the first payment.')}
        title={mode === 'both' ? tx('Money in and costs') : tx('Profit')}
        subtitle={`${tx('Last')} ${months.length} ${tx('months')}: ${money(totals.revenue - totals.expenses)} MAD ${tx('profit')}`}
        series={mode === 'both' ? [{ name: tx('Money in') }, { name: tx('Costs') }] : [{ name: tx('Profit') }]}
        data={mode === 'both' ? both : months.map((m, i) => ({ ...gain[i], values: [m.revenue - m.expenses] }))}
        unit="MAD"
        firstColumn={tx('Month')}
        actions={
          <div role="group" aria-label={tx('View')} className="flex rounded-lg border border-hairline p-0.5">
            {([['both', 'Money in and costs'], ['profit', 'Profit']] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)} className={cn('h-8 rounded-md px-2.5 text-sm font-medium', mode === id ? 'bg-primary/10 text-primary' : 'text-text-muted hover:text-foreground')}>
                {tx(label)}
              </button>
            ))}
          </div>
        }
      >
        <ColumnChart
          key={mode}
          data={mode === 'both' ? both : gain}
          series={mode === 'both' ? [{ name: tx('Money in') }, { name: tx('Costs') }] : [{ name: tx('Profit') }]}
          unit="MAD"
          height={300}
          label={mode === 'both' ? tx('Money in and costs') : tx('Profit')}
        />
      </ChartCard>

      <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
        <Card className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">{tx('Cars that bring the most')}</h2>
          <p className="mb-3 mt-0.5 text-sm text-text-muted">{tx('Last 12 months')}</p>
          {data.topCars.length === 0 ? (
            <p className="py-6 text-sm text-text-muted">{tx('No rentals yet.')}</p>
          ) : (
            <RankBars unit="MAD" onSelect={(id) => router.push(`/dashboard/fleet/${id}`)} rows={data.topCars.map((c) => ({ id: c.id, label: c.name, value: Math.round(c.revenue), note: `${c.rentals} ${tx('rentals')}` }))} />
          )}
        </Card>
        <Card className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">{tx('Where the money goes')}</h2>
          <p className="mb-3 mt-0.5 text-sm text-text-muted">{tx('Costs of the last 12 months')}</p>
          {data.costsByCategory.length === 0 ? (
            <p className="py-6 text-sm text-text-muted">{tx('No costs yet.')}</p>
          ) : (
            <RankBars
              unit="MAD"
              rows={data.costsByCategory.slice(0, 6).map((c) => ({
                id: c.category,
                label: tx(CATEGORY_LABEL[c.category] ?? 'Other'),
                value: Math.round(c.amount),
                note: `${Math.round((c.amount / Math.max(costs, 1)) * 100)}%`,
              }))}
            />
          )}
        </Card>
      </div>

      <ChartCard
        empty={tx('No car was rented in these days.')}
        title={tx('How busy your cars were')}
        subtitle={tx('Share of your cars with clients each day, last 30 days')}
        series={[{ name: tx('Cars with clients') }]}
        data={occupancy}
        unit="%"
        firstColumn={tx('Day')}
      >
        <AreaChart data={occupancy} series={[{ name: tx('Cars with clients') }]} unit="%" max={100} height={220} label={tx('How busy your cars were')} />
      </ChartCard>

      <div className="grid gap-6 lg:grid-cols-3 lg:gap-8">
        <Card className="p-5 sm:p-6 lg:col-span-2">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">{tx('What to expect in 30 days')}</h2>
          <p className="mt-0.5 text-sm text-text-muted">{tx('An estimate from your bookings, payments and planned costs')}</p>
          <p className={cn('mt-4 text-3xl font-semibold tracking-tight', data.forecast.projected30Day >= 0 ? 'text-success' : 'text-danger')}>
            {data.forecast.projected30Day >= 0 ? '+' : '−'}{money(Math.abs(data.forecast.projected30Day))} <span className="text-base font-normal">MAD</span>
          </p>
          <ul className="mt-4 divide-y divide-hairline text-sm">
            {[...inflow.map((f) => ({ ...f, in: true })), ...outflow.map((f) => ({ ...f, in: false }))].map((f) => (
              <li key={f.source} className="flex items-center justify-between gap-4 py-3">
                <span className="text-text-muted">{flowText(f.source, tx)}</span>
                <span className={cn('shrink-0 font-semibold tabular', f.in ? 'text-success' : 'text-danger')}>{f.in ? '+' : '−'}{money(f.amount)} MAD</span>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-6 lg:space-y-8">
          <Card className="p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground"><Lightbulb className="h-5 w-5 text-warning" />{tx('Advice')}</h2>
            <p className="mt-2 text-sm text-text-muted">{tx(advice.text)}</p>
            <Link href={advice.href} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline">
              {tx(advice.button)} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          </Card>
          <Card className="p-5 sm:p-6">
            <h2 className="mb-2 text-lg font-semibold tracking-tight text-foreground">{tx('Needs attention')}</h2>
            {data.exceptions.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-text-muted"><CheckCircle2 className="h-4 w-4 text-success" />{tx('Nothing urgent')}</p>
            ) : (
              <ul className="-mx-2">
                {data.exceptions.map((ex) => (
                  <li key={ex.id}>
                    <Link href={ex.link} className="flex items-start gap-3 rounded-lg px-2 py-2 text-sm text-text-muted hover:bg-surface-raised hover:text-foreground">
                      <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', ex.severity === 'danger' ? 'bg-danger' : ex.severity === 'warning' ? 'bg-warning' : 'bg-info')} />
                      {attentionText(ex.msg, tx)}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
