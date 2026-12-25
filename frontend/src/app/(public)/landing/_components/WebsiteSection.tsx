"use client";

import Image from 'next/image';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

const GIVES = [
  'Only your name, your colour and your cars.',
  'One link to share on WhatsApp, Instagram and Facebook.',
  'Clients see which cars are free and ask for one, without an account.',
  'Your free cars also appear on the CarHub marketplace.',
];

/** Every agency gets a website the day it joins. Two real ones, made by CarHub from sample agencies. */
export default function WebsiteSection() {
  const tx = useTx();
  const locale = useLocale();
  const lang = locale === 'fr' || locale === 'ar' ? locale : 'en';
  return (
    <section id="website" className="relative scroll-mt-24 border-t border-hairline py-24 md:py-32">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 lg:grid-cols-2 lg:gap-20">
        <div>
          <h2 className="display mb-5 text-4xl text-foreground md:text-5xl">{tx('Your agency gets its own website.')}</h2>
          <p className="text-lg leading-relaxed text-text-muted">{tx('Add your cars. The website makes itself, and it is always up to date.')}</p>
          <ul className="mt-8 space-y-4">
            {GIVES.map((g) => (
              <li key={g} className="flex gap-3 text-foreground">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden /> {tx(g)}
              </li>
            ))}
          </ul>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Link href="/signup"><Button variant="primary" size="lg" className="w-full">{tx('Create my website')}</Button></Link>
            <Link href="/cars"><Button variant="outline" size="lg" className="w-full">{tx('See the marketplace')}</Button></Link>
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-md items-start gap-4 sm:gap-6">
          {['site-1', 'site-2'].map((name, i) => (
            <div key={name} className={cn('min-w-0 flex-1 overflow-hidden rounded-[1.75rem] border-[6px] border-[#34313a] bg-[#34313a] shadow-soft', i === 1 && 'mt-14')}>
              <Image src={`/img/tour/${lang}/${name}.webp`} alt={tx('Website of a sample agency on a phone')} width={585} height={960} className="block h-auto w-full rounded-[1.35rem]" unoptimized />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
