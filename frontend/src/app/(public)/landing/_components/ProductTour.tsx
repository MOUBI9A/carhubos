"use client";

import React from 'react';
import Image from 'next/image';
import { useLocale } from 'next-intl';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

/** Real screens of the product, taken from the demo agency (sample data). */
const SCREENS = [
  {
    src: '/img/tour/dashboard.webp',
    title: 'See your day in one look',
    body: 'Money this month, cars on rent, papers to renew and clients who are waiting.',
  },
  {
    src: '/img/tour/bookings.webp',
    title: 'Know who has which car',
    body: 'A calendar with every car and every rental. The same car can never be booked twice for the same days.',
  },
  {
    src: '/img/tour/fleet.webp',
    title: 'Every car, its papers and its margin',
    body: 'You see which cars earn money after repairs, and which papers end soon.',
  },
  {
    src: '/img/tour/overview.webp',
    title: 'Understand your business',
    body: 'Revenue and costs month by month, with simple advice on what to do next.',
  },
];

export default function ProductTour() {
  const tx = useTx();
  const locale = useLocale();
  const lang = locale === 'fr' || locale === 'ar' ? locale : 'en';
  return (
    <section id="product" className="relative scroll-mt-24 border-t border-hairline py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mb-14 max-w-3xl md:mb-20">
          <h2 className="display mb-5 text-4xl text-foreground md:text-5xl lg:text-6xl">{tx('This is the product.')}</h2>
          <p className="text-lg leading-relaxed text-text-muted">
            {tx('Real screens from our demo agency. The names and numbers in them are samples.')}
          </p>
        </div>

        <div className="space-y-20 md:space-y-28">
          {SCREENS.map((s, i) => (
            <div key={s.src} className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
              <div className={cn('lg:col-span-4', i % 2 === 1 && 'lg:order-2')}>
                <h3 className="display mb-3 text-2xl text-foreground md:text-3xl">{tx(s.title)}</h3>
                <p className="text-base leading-relaxed text-text-muted">{tx(s.body)}</p>
              </div>
              <div className={cn('lg:col-span-8', i % 2 === 1 && 'lg:order-1')}>
                <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft">
                  <Image
                    src={s.src.replace('/tour/', `/tour/${lang}/`)}
                    alt={tx(s.title)}
                    width={1440}
                    height={900}
                    sizes="(min-width: 1024px) 720px, 100vw"
                    className="block h-auto w-full"
                    unoptimized
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
