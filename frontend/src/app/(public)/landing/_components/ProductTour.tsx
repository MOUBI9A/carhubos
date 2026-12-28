"use client";

import { useState } from 'react';
import Image from 'next/image';
import { useLocale } from 'next-intl';
import { ChevronDown, Baby, BellRing, CircleHelp, FileSpreadsheet, FileWarning, Gauge, IdCard, Languages, ReceiptText, Smartphone, Star, Tag, Wrench, type LucideIcon } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { fill } from '@/lib/site';
import { cn } from '@/lib/utils';

/** How many screens a visitor sees before asking for more. */
const FIRST = 3;

/** Real screens of the product, taken from the demo agency (sample data). */
const SCREENS: { src?: string; phones?: string[]; title: string; body: string }[] = [
  {
    src: '/img/tour/dashboard.webp',
    title: 'See your day in one look',
    body: 'The cars that leave and come back today, the clients who are waiting, the money and the papers.',
  },
  {
    src: '/img/tour/bookings.webp',
    title: 'Know who has which car',
    body: 'A calendar with every car and every rental. The same car can never be booked twice for the same days.',
  },
  {
    phones: ['rental', 'change'],
    title: 'One window for the whole rental',
    body: 'Contract, payment, deposit: you see what is done and what is missing. The client wants two days more or another car? The new price is there before you say yes.',
  },
  {
    phones: ['sign', 'agent'],
    title: 'The client signs on a phone',
    body: 'At the desk or from a private link. The signed contract goes back to you as a PDF. Your team also works from its phones, with alerts when CarHub is closed.',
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

/** The rest of a day at the agency, one line each. */
const MORE: [LucideIcon, string][] = [
  [Tag, 'Prices for a week, a month, the weekend and the summer'],
  [Baby, 'Child seat, second driver and other extras on the same bill'],
  [Gauge, 'Kilometers and fuel when the car leaves and comes back'],
  [FileWarning, 'A traffic fine arrives: CarHub finds the driver'],
  [Wrench, 'Repairs with parts and price, and a reminder before every oil change'],
  [ReceiptText, 'Invoices with VAT, and one Excel file for your accountant'],
  [Star, 'Your clients give stars, and your website shows them'],
  [FileSpreadsheet, 'Your clients and cars come in from Excel'],
  [BellRing, 'An alert on your phone for every new request, and your day each morning'],
  [IdCard, 'The driving licence and the ID card: one photo with the phone'],
  [Languages, 'French, Arabic and English'],
  [CircleHelp, 'Help with short steps, inside the app'],
  [Smartphone, 'Works on iPhone and Android, nothing to buy'],
];

export default function ProductTour() {
  const tx = useTx();
  const locale = useLocale();
  const lang = locale === 'fr' || locale === 'ar' ? locale : 'en';
  const [all, setAll] = useState(false);
  return (
    <section id="product" className="relative scroll-mt-24 border-t border-hairline py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mb-12 max-w-3xl md:mb-16">
          <h2 className="display mb-5 text-4xl text-foreground md:text-5xl lg:text-6xl">{tx('This is the product.')}</h2>
          <p className="text-lg leading-relaxed text-text-muted">
            {tx('Real screens from our demo agency. The names and numbers in them are samples.')}
          </p>
        </div>

        <div className="space-y-16 md:space-y-24">
          {SCREENS.slice(0, all ? SCREENS.length : FIRST).map((s, i) => (
            <div key={s.title} className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
              <div className={cn('lg:col-span-4', i % 2 === 1 && 'lg:order-2')}>
                <h3 className="display mb-3 text-2xl text-foreground md:text-3xl">{tx(s.title)}</h3>
                <p className="text-base leading-relaxed text-text-muted">{tx(s.body)}</p>
              </div>
              <div className={cn('lg:col-span-8', i % 2 === 1 && 'lg:order-1')}>
                {s.phones ? (
                  <div className="mx-auto flex max-w-lg items-start gap-4 sm:gap-8">
                    {s.phones.map((name, n) => (
                      <div key={name} className={cn('min-w-0 flex-1 overflow-hidden rounded-[1.75rem] border-[6px] border-[#34313a] bg-[#34313a] shadow-soft', n === 1 && 'mt-14')}>
                        <Image src={`/img/tour/${lang}/${name}.webp`} alt={tx(name === 'agent' ? 'The phone of a team member' : s.title)} width={585} height={1140} className="block h-auto w-full rounded-[1.35rem]" unoptimized />
                      </div>
                    ))}
                  </div>
                ) : (
                <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft">
                  <Image
                    src={s.src!.replace('/tour/', `/tour/${lang}/`)}
                    alt={tx(s.title)}
                    width={1440}
                    height={900}
                    sizes="(min-width: 1024px) 720px, 100vw"
                    className="block h-auto w-full"
                    unoptimized
                  />
                </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {!all && (
          <div className="mt-14 text-center md:mt-20">
            <button type="button" onClick={() => setAll(true)} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-border px-6 text-base font-semibold text-foreground transition-colors hover:bg-foreground/5">
              {fill(tx('Show {n} more screens'), { n: SCREENS.length - FIRST })} <ChevronDown className="h-5 w-5" aria-hidden />
            </button>
          </div>
        )}

        <details className="group mt-14 rounded-2xl border border-hairline bg-surface md:mt-20">
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 px-6 text-lg font-semibold text-foreground [&::-webkit-details-marker]:hidden">
            {fill(tx('Also inside: {n} more things'), { n: MORE.length })}
            <ChevronDown className="h-5 w-5 shrink-0 text-text-muted transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="grid gap-x-10 gap-y-5 border-t border-hairline p-6 sm:grid-cols-2 lg:grid-cols-3">
            {MORE.map(([Icon, line]) => (
              <li key={line} className="flex items-start gap-3.5 text-base leading-relaxed text-foreground">
                <Icon className="mt-1 h-5 w-5 shrink-0 text-primary" strokeWidth={1.5} aria-hidden />
                {tx(line)}
              </li>
            ))}
          </ul>
        </details>
      </div>
    </section>
  );
}
