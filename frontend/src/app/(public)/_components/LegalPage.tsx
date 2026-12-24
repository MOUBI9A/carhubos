"use client";

import Link from 'next/link';
import { useLocale } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { defaultLocale, isLocale, type Locale } from '@/i18n/config';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { LEGAL_UPDATED, type LegalText } from './legal-text';

/** Privacy and terms: short words, in the reader's language. */
export function LegalPage({ text }: { text: Record<Locale, LegalText> }) {
  const locale = useLocale();
  const tx = useTx();
  const dates = useDates();
  const { title, intro, sections } = text[isLocale(locale) ? locale : defaultLocale];
  return (
    <article className="mx-auto max-w-3xl px-6 py-14 sm:py-20">
      <Link href="/landing" className="inline-flex items-center gap-2 text-sm text-text-muted hover:text-foreground">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {tx('Home')}
      </Link>
      <h1 className="mt-6 font-display text-4xl text-foreground sm:text-5xl">{title}</h1>
      <p className="mt-4 text-lg leading-relaxed text-text-muted">{intro}</p>
      {sections.map((s) => (
        <section key={s.title} className="mt-10">
          <h2 className="text-xl font-semibold text-foreground">{s.title}</h2>
          {s.body.map((p) => (
            <p key={p} className="mt-3 leading-relaxed text-text-muted">{p}</p>
          ))}
        </section>
      ))}
      <p className="mt-12 border-t border-hairline pt-6 text-sm text-text-faint">
        CarHub, Boulevard de la Corniche, Casablanca. {tx('Last change:')} {dates.full(LEGAL_UPDATED)}
      </p>
    </article>
  );
}
