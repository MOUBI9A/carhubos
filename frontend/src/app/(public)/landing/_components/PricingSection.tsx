"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { InEveryPlan, MonthOrYear, PlanTable } from '@/components/PlanTable';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { type PlanInfo, type Soon } from '@/lib/plans';

interface Prices {
  salesOpen: boolean;
  trialDays: number;
  soon: Soon;
  plans: PlanInfo[];
}

export default function PricingSection() {
  const tx = useTx();
  const [prices, setPrices] = useState<Prices | null>(null);
  const [months, setMonths] = useState<1 | 12>(1);

  useEffect(() => {
    api
      .get<Prices>('/platform/plans')
      .then((res) => setPrices(res.data))
      .catch(() => undefined);
  }, []);

  // Nothing until we have the real plans: never a price that is not true.
  if (!prices?.plans?.length) return <section id="pricing" className="scroll-mt-24" />;

  return (
    <section id="pricing" className="relative scroll-mt-24 border-t border-hairline py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <h2 className="display mb-5 text-4xl text-foreground md:text-5xl lg:text-6xl">{tx('Start free. Pay when you grow.')}</h2>
            <p className="text-lg leading-relaxed text-text-muted">
              {tx(prices.salesOpen ? 'One free plan and four paid ones. You pay by bank transfer, by month or by year.' : 'Everything is free during the beta. These are the prices for later.')}
            </p>
          </div>
          <MonthOrYear months={months} onChange={setMonths} />
        </div>
        <PlanTable
          plans={prices.plans}
          soon={prices.soon}
          months={months}
          first={3}
          action={(plan) => (
            <Link href="/signup" className="block">
              <Button variant={plan.key === 'PRO' ? 'primary' : 'outline'} className="w-full">{tx('Start free')}</Button>
            </Link>
          )}
        />
        <InEveryPlan />
        <p className="mt-6 text-sm text-text-muted">{prices.salesOpen && prices.trialDays > 0 ? `${prices.trialDays} ${tx('days of Pro to try, without a bank card.')}` : tx('Prices in dirhams. No bank card needed.')}</p>
      </div>
    </section>
  );
}
