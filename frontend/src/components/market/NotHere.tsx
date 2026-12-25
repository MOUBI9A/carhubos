"use client";

import Link from 'next/link';
import { useTx } from '@/i18n/tx';
import { mainSite } from '@/lib/hosts';
import { MarketFrame, wrap } from './Frames';

const button = 'mt-7 inline-flex min-h-12 items-center rounded-xl bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90';

/** `back` = at the address of an agency, where no other agency is named: back to its own cars. */
export function NotHere({ title, text, back = false }: { title: string; text: string; back?: boolean }) {
  const tx = useTx();
  const words = (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{tx(title)}</h1>
      <p className="mt-3 text-text-muted">{tx(text)}</p>
    </>
  );
  if (back)
    return (
      <div className="flex min-h-screen items-center bg-background text-foreground">
        <div className={`${wrap} max-w-lg text-center`}>
          {words}
          <Link href="/" className={button}>{tx('See our cars')}</Link>
        </div>
      </div>
    );
  return (
    <MarketFrame>
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        {words}
        <a href={mainSite('/cars')} className={button}>{tx('See all free cars')}</a>
      </div>
    </MarketFrame>
  );
}
