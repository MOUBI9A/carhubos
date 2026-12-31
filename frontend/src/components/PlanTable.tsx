"use client";

import { useState, type ReactNode } from 'react';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { Check, ChevronDown, Minus } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { IN_EVERY_PLAN, PLAN_FOR, planRows, priceOf, type PlanInfo, type PlanRow, type Soon } from '@/lib/plans';
import { cn } from '@/lib/utils';

export function MonthOrYear({ months, onChange }: { months: 1 | 12; onChange: (months: 1 | 12) => void }) {
  const tx = useTx();
  return (
    <div role="group" aria-label={tx('How often do you pay?')} className="inline-flex rounded-xl border border-hairline bg-surface p-1">
      {([1, 12] as const).map((m) => (
        <button key={m} type="button" aria-pressed={months === m} onClick={() => onChange(m)} className={cn('min-h-10 rounded-lg px-4 text-sm font-semibold transition-colors', months === m ? 'bg-primary text-primary-foreground' : 'text-text-muted hover:text-foreground')}>
          {tx(m === 1 ? 'By month' : 'By year, 2 months free')}
        </button>
      ))}
    </div>
  );
}

function Value({ value }: { value: string | boolean }) {
  const tx = useTx();
  if (value === true) return <Check className="mx-auto h-5 w-5 text-primary" aria-label={tx('Yes')} />;
  if (value === false) return <Minus className="mx-auto h-4 w-4 text-text-faint" aria-label={tx('No')} />;
  return <>{value}</>;
}

/**
 * All plans side by side on a computer, one under the other on a phone. `action` draws the button of a plan.
 * `first`: show only this many lines, and a button for the rest (the first page of the website).
 */
export function PlanTable({ plans, soon, months, current, action, first }: { plans: PlanInfo[]; soon: Soon; months: 1 | 12; current?: string; action?: (plan: PlanInfo) => ReactNode; first?: number }) {
  const tx = useTx();
  const format = useFormatter();
  const locale = useLocale();
  const rows = planRows(tx, (n) => format.number(n), soon, locale);
  const [open, setOpen] = useState<string | null>(current ?? null);
  const [whole, setWhole] = useState(!first);
  const shown = whole ? rows : rows.slice(0, first);

  const price = (p: PlanInfo) => (
    <span className="flex flex-wrap items-baseline gap-x-1.5 lg:flex-col">
      <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">{format.number(priceOf(p.priceMonthly, months))}</span>
      <span className="text-sm text-text-muted">{tx(p.currency)} / {tx(months === 12 && p.priceMonthly > 0 ? 'year' : 'month')}</span>
    </span>
  );
  const label = (r: PlanRow) => (
    <>
      {tx(r.label)}
      {r.soon && <span className="ms-2 whitespace-nowrap rounded-md bg-warning/10 px-1.5 py-0.5 text-xs font-medium text-warning">{tx('Coming soon')}</span>}
    </>
  );

  return (
    <>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup><col className="w-[24%]" />{plans.map((p) => <col key={p.key} />)}</colgroup>
          <thead>
            <tr className="align-top">
              <td />
              {plans.map((p) => (
                <th key={p.key} scope="col" className={cn('px-4 pb-6 pt-5 text-start font-normal', p.key === current && 'rounded-t-2xl bg-primary/8')}>
                  <span className="block text-base font-semibold text-foreground">{p.name}</span>
                  <span className="mt-1 block min-h-[3.75rem] text-sm leading-snug text-text-muted">{tx(PLAN_FOR[p.key] ?? '')}</span>
                  <span className="mt-4 block">{price(p)}</span>
                  {action && <span className="mt-4 block">{action(p)}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.label} className="border-t border-hairline">
                <th scope="row" className="py-3 pe-4 text-start font-normal leading-snug text-text-muted">{label(r)}</th>
                {plans.map((p) => <td key={p.key} className={cn('px-4 py-3 text-center font-medium text-foreground tabular-nums', p.key === current && 'bg-primary/8')}><Value value={r.value(p)} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {!whole && (
          <button type="button" onClick={() => setWhole(true)} className="mt-4 flex min-h-11 items-center gap-1.5 border-t border-hairline pt-4 text-sm font-semibold text-primary">
            {tx('Compare everything in the plans')} <ChevronDown className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      <ul className="space-y-3 lg:hidden">
        {plans.map((p) => (
          <li key={p.key} className={cn('rounded-2xl border bg-surface p-5', p.key === current ? 'border-primary' : 'border-hairline')}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-lg font-semibold text-foreground">{p.name}</p>
                <p className="mt-0.5 text-sm text-text-muted">{tx(PLAN_FOR[p.key] ?? '')}</p>
              </div>
              <div className="shrink-0 text-end [&>span]:justify-end">{price(p)}</div>
            </div>
            <button type="button" aria-expanded={open === p.key} onClick={() => setOpen(open === p.key ? null : p.key)} className="mt-3 flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary">
              {tx('What is in it')} <ChevronDown className={cn('h-4 w-4 transition-transform', open === p.key && 'rotate-180')} />
            </button>
            {open === p.key && (
              <dl className="mt-1 divide-y divide-hairline text-sm">
                {rows.map((r) => (
                  <div key={r.label} className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="text-text-muted">{label(r)}</dt>
                    <dd className="shrink-0 font-medium text-foreground"><Value value={r.value(p)} /></dd>
                  </div>
                ))}
              </dl>
            )}
            {action && <div className="mt-4">{action(p)}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}

/** What nobody pays for. */
export function InEveryPlan() {
  const tx = useTx();
  return (
    <div className="mt-6">
      <p className="text-sm font-semibold text-foreground">{tx('In every plan:')}</p>
      <ul className="mt-2.5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-text-muted">
        {IN_EVERY_PLAN.map((x) => <li key={x} className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-primary" />{tx(x)}</li>)}
      </ul>
    </div>
  );
}
