"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/badge';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';

interface PublicPlan {
  id: string;
  key: string;
  name: string;
  description: string | null;
  priceMonthly: number;
  currency: string;
  maxCars: number | null;
  maxStaff: number | null;
  maxBookingsPerMonth: number | null;
  features: string[];
  sortOrder: number;
}

const FEATURE_LABELS: Record<string, string> = {
  trust_network: 'Client score and blacklist',
  hub: 'Share cars with partner agencies',
  ai_vision: 'Photo damage check (coming soon)',
  reports: 'Reports to download',
  api_access: 'Connect your own tools',
  priority_support: 'Fast help',
};

const PLAN_TEXT: Record<string, string> = {
  STARTER: 'For a small agency that is starting.',
  PRO: 'For an agency that is growing.',
  BUSINESS: 'For a large fleet or several branches.',
};

function limitLine(plan: PublicPlan, tx: (text: string) => string): string[] {
  return [
    plan.maxCars === null ? tx('As many cars as you want') : `${plan.maxCars} ${tx('cars')}`,
    plan.maxStaff === null ? tx('As many team members as you want') : `${plan.maxStaff} ${tx('team members')}`,
    plan.maxBookingsPerMonth === null ? tx('As many bookings as you want') : `${plan.maxBookingsPerMonth} ${tx('bookings per month')}`,
  ];
}

export default function PricingSection() {
  const tx = useTx();
  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api
      .get<PublicPlan[]>('/platform/plans')
      .then((res) => setPlans(res.data))
      .catch(() => setPlans([]))
      .finally(() => setLoaded(true));
  }, []);

  // Render nothing until we have real plans (no fabricated pricing).
  if (!loaded || plans.length === 0) return null;

  const featured = 'PRO';

  return (
    <section id="pricing" className="relative py-24 md:py-32 scroll-mt-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="text-center max-w-2xl mx-auto mb-14 md:mb-16">
          <div className="flex justify-center mb-5">
            <Badge variant="trust">{tx('Free during the beta')}</Badge>
          </div>
          <h2 className="display text-4xl md:text-5xl lg:text-6xl text-foreground mb-5">
            {tx('Simple prices')}
          </h2>
          <p className="text-lg text-text-muted leading-relaxed">
            {tx('Everything is free during the beta. These are the prices for later.')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto items-stretch">
          {plans.map((plan) => {
            const isFeatured = plan.key === featured;
            return (
              <div
                key={plan.id}
                className={cn(
                  'relative flex flex-col rounded-2xl p-8',
                  isFeatured
                    ? 'bg-surface-raised border border-metal/30 shadow-soft md:-translate-y-3'
                    : 'bg-surface border border-hairline',
                )}
              >
                {isFeatured && (
                  <span className="absolute -top-3 start-1/2 -translate-x-1/2">
                    <Badge variant="trust">{tx('Our choice')}</Badge>
                  </span>
                )}
                <p className="eyebrow mb-4">{plan.name}</p>
                <div className="flex items-end gap-1.5 mb-2">
                  <span
                    className={cn(
                      'font-mono tabular text-4xl font-semibold',
                      isFeatured ? 'metal-text' : 'text-foreground',
                    )}
                  >
                    {new Intl.NumberFormat('en-US').format(plan.priceMonthly)}
                  </span>
                  <span className="text-xs text-text-faint mb-1.5">{plan.currency} / {tx('month')}</span>
                </div>
                <p className="text-sm text-text-muted leading-relaxed min-h-[2.5rem] mb-6">
                  {tx(PLAN_TEXT[plan.key] ?? plan.description ?? '')}
                </p>

                <div className="border-t border-hairline pt-6 space-y-2.5 flex-1">
                  {limitLine(plan, tx).map((l) => (
                    <div key={l} className="flex items-center gap-2.5 text-sm text-text-muted">
                      <Check className="h-4 w-4 text-primary shrink-0" /> {l}
                    </div>
                  ))}
                  {plan.features.map((f) => (
                    <div key={f} className="flex items-center gap-2.5 text-sm text-text-muted">
                      <Check className="h-4 w-4 text-primary shrink-0" /> {tx(FEATURE_LABELS[f] ?? f)}
                    </div>
                  ))}
                </div>

                <Link href="/signup" className="mt-8">
                  <Button variant={isFeatured ? 'premium' : 'outline'} className="w-full">
                    {tx('Start free')}
                  </Button>
                </Link>
              </div>
            );
          })}
        </div>

        <p className="text-center text-sm text-text-faint mt-10">
          {tx('Prices in dirhams, VAT included. No bank card needed now.')}
        </p>
      </div>
    </section>
  );
}
