"use client";

import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { findNav } from '@/lib/nav';
import { count } from '@/lib/numbers';

interface Usage {
  days: number;
  steps: { key: string; count: number }[];
  market: { cars: number; car: number; agency: number; agencyCar: number };
  pages: { place: string; count: number }[];
  quiet: number;
}

const STEP: Record<string, string> = {
  landing: 'Opened the first page',
  demo: 'Opened the demo',
  signup: 'Opened the sign-up page',
  made: 'Made an account',
  verified: 'Confirmed the email',
  ready: 'Finished the set-up',
  car: 'Added a car',
  booking: 'Made a booking',
};

function Bars({ rows, label }: { rows: { name: string; value: number }[]; label: string }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul aria-label={label} className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.name} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,15rem)_1fr_auto]">
          <span dir="auto" className="truncate text-text-muted">{r.name}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-surface-raised" aria-hidden>
            <span className="block h-full rounded-full bg-primary" style={{ width: `${r.value ? Math.max(2, (r.value / top) * 100) : 0}%` }} />
          </span>
          <span className="min-w-10 text-end font-semibold tabular text-foreground">{count(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/** How CarHub is used, in numbers only: the steps of a new agency and the pages opened most. */
export function UsageNumbers() {
  const tx = useTx();
  const [data, setData] = useState<Usage | null | undefined>(undefined);
  useEffect(() => {
    api.get<Usage>('/saas-admin/usage').then((r) => setData(r.data), () => setData(null));
  }, []);
  if (data === null) return null;

  const pageName = (place: string) => {
    const found = findNav({ role: 'OWNER' }, place.replace('/…', '/x')) ?? findNav({ role: 'AGENT' }, place);
    return found ? tx(found.page.label) : place;
  };

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold text-foreground">{tx('How CarHub is used, last 30 days')}</h2>
        <p className="mt-0.5 text-sm text-text-muted">{tx('Only numbers: no name, no agency, no device. A page counts one time in each visit.')}</p>
      </div>
      {data === undefined ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5 sm:p-6">
            <h3 className="mb-1 text-base font-semibold text-foreground">{tx('From the first page to the first booking')}</h3>
            <p className="mb-4 text-sm text-text-muted">{tx('Where new agencies stop. Example agencies are not counted.')}</p>
            <Bars label={tx('From the first page to the first booking')} rows={data.steps.map((s) => ({ name: tx(STEP[s.key] ?? s.key), value: s.count }))} />
          </Card>
          <Card className="p-5 sm:p-6">
            <h3 className="mb-1 text-base font-semibold text-foreground">{tx('Pages opened most inside the app')}</h3>
            <p className="mb-4 text-sm text-text-muted">{data.quiet > 0 ? `${data.quiet} ${tx('other pages are opened less.')}` : tx('A page nobody opens is a page to make easier, or to remove.')}</p>
            {data.pages.length ? <Bars label={tx('Pages opened most inside the app')} rows={data.pages.map((p) => ({ name: pageName(p.place), value: p.count }))} /> : <p className="text-sm text-text-muted">{tx('No number yet. They start today.')}</p>}
            <h3 className="mb-3 mt-6 border-t border-hairline pt-5 text-base font-semibold text-foreground">{tx('Websites for clients')}</h3>
            <Bars
              label={tx('Websites for clients')}
              rows={[
                { name: tx('Marketplace, list of cars'), value: data.market.cars },
                { name: tx('Marketplace, one car'), value: data.market.car },
                { name: tx('Websites of agencies'), value: data.market.agency + data.market.agencyCar },
              ]}
            />
          </Card>
        </div>
      )}
    </section>
  );
}
