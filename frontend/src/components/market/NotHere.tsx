"use client";

import Link from 'next/link';
import { useTx } from '@/i18n/tx';
import { MarketFrame } from './Frames';

export function NotHere({ title, text }: { title: string; text: string }) {
  const tx = useTx();
  return (
    <MarketFrame>
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">{tx(title)}</h1>
        <p className="mt-3 text-text-muted">{tx(text)}</p>
        <Link href="/cars" className="mt-7 inline-flex min-h-12 items-center rounded-xl bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90">{tx('See all free cars')}</Link>
      </div>
    </MarketFrame>
  );
}
