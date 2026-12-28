"use client";

import { useEffect, useState } from 'react';
import { Gift } from 'lucide-react';
import { Switch } from '@/components/care/Switch';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { fill } from '@/lib/site';
import { useDates } from '@/lib/useDates';

type Row = { customerId: string; agency: string; offersOk: boolean; percent: number; until: string | null; next: { rentals: number; off: number } | null };

/** What the client pays less at each agency, and who may send wishes and offers. */
export function MyAdvantages() {
  const tx = useTx();
  const dates = useDates();
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    api.get<Row[]>('/portal/benefits').then((r) => setRows(r.data), () => {});
  }, []);
  if (!rows.length) return null;
  const say = async (row: Row, offersOk: boolean) => {
    const put = (ok: boolean) => setRows((list) => list.map((r) => (r.customerId === row.customerId ? { ...r, offersOk: ok } : r)));
    put(offersOk);
    try {
      await api.put('/portal/offers', { customerId: row.customerId, ok: offersOk });
    } catch {
      put(row.offersOk);
    }
  };
  return (
    <section aria-label={tx('My advantages')} className="rounded-2xl border border-hairline bg-surface p-5">
      <h2 className="font-semibold text-foreground">{tx('My advantages')}</h2>
      <ul className="divide-y divide-hairline">
        {rows.map((r) => (
          <li key={r.customerId} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4 last:pb-0">
            <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
              <Gift className={r.percent ? 'mt-0.5 h-5 w-5 shrink-0 text-primary' : 'mt-0.5 h-5 w-5 shrink-0 text-text-faint'} aria-hidden />
              <div className="min-w-0">
                <p dir="auto" className="font-medium text-foreground">{r.agency}</p>
                <p className="text-sm text-text-muted">
                  {r.percent > 0 && <span className="font-semibold text-success">{r.until ? fill(tx('{n}% less until {day}'), { n: r.percent, day: dates.medium(r.until.slice(0, 10)) }) : fill(tx('{n}% less on every rental'), { n: r.percent })}. </span>}
                  {r.next ? fill(tx(r.next.rentals === 1 ? '1 more rental for {off}% less' : '{n} more rentals for {off}% less'), { n: r.next.rentals, off: r.next.off }) : !r.percent && tx('No discount now')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm text-text-muted">{tx('Wishes and offers')}</span>
              <Switch on={r.offersOk} label={fill(tx('Wishes and offers from {agency}'), { agency: r.agency })} onChange={(ok) => say(r, ok)} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
