import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import Link from 'next/link';
import { MapPinOff } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { translate } from '@/i18n/dictionary';

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${translate('This page does not exist', await getLocale())} | CarHub`, robots: { index: false } };
}

/** An address with a mistake in it, or an old link. */
export default async function NotFound() {
  const locale = await getLocale();
  const tx = (text: string) => translate(text, locale);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center text-foreground">
      <Link href="/" className="mb-12 flex items-center gap-2 font-display text-xl"><BrandMark className="h-8 w-8 text-primary" />CarHub</Link>
      <MapPinOff className="h-12 w-12 text-text-faint" strokeWidth={1.5} aria-hidden />
      <h1 className="mt-5 text-2xl font-semibold tracking-tight md:text-3xl">{tx('This page does not exist')}</h1>
      <p className="mt-2 max-w-md text-text-muted">{tx('Maybe the link is old, or a letter is missing in the address.')}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/" className="inline-flex min-h-12 items-center rounded-xl bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90">{tx('Go to the first page')}</Link>
        <Link href="/cars" className="inline-flex min-h-12 items-center rounded-xl border border-border px-6 font-semibold hover:bg-foreground/5">{tx('See all free cars')}</Link>
      </div>
    </main>
  );
}
