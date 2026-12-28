"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Building2, ChevronRight, KeyRound, Loader2, UserRound } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { DEMO_HOME, type DemoRole } from '@/lib/demo';

const TYPES: { as: DemoRole; word: string; text: string; icon: typeof Building2 }[] = [
  { as: 'OWNER', word: 'Owner', text: 'The person who runs the agency: cars, bookings, money and team.', icon: Building2 },
  { as: 'AGENT', word: 'Agent', text: 'The person at the desk: gives the cars and takes them back.', icon: KeyRound },
  { as: 'RENTER', word: 'Client', text: 'The person who rents: their cars, papers and invoices.', icon: UserRound },
];

/** ?as=agent opens that account at once: a short address for a message or a slide. */
const asked = (): DemoRole | null => {
  const as = new URLSearchParams(window.location.search).get('as')?.toLowerCase();
  return as === 'owner' ? 'OWNER' : as === 'agent' ? 'AGENT' : as === 'client' ? 'RENTER' : null;
};

/** The visitor chooses who they want to be, and the example opens. Somebody logged in for real is asked first. */
export function OpenDemo() {
  const tx = useTx();
  const [state, setState] = useState<'choose' | 'opening' | 'in' | 'failed'>('choose');
  const [as, setAs] = useState<DemoRole>('OWNER');
  const started = useRef(false);

  const open = useCallback(async (who: DemoRole) => {
    setAs(who);
    setState('opening');
    try {
      await api.post('/auth/demo', { as: who });
      window.location.replace(DEMO_HOME[who]);
    } catch (err) {
      setState((err as { response?: { data?: { code?: string } } }).response?.data?.code === 'ALREADY_IN' ? 'in' : 'failed');
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const who = asked();
    if (who) void open(who);
  }, [open]);

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-background px-5 py-24 text-center text-foreground">
      <div className="absolute end-6 top-6"><LocaleSwitcher variant="pills" /></div>
      <Link href="/landing" className="mb-8 flex items-center gap-2 font-display text-xl"><BrandMark className="h-8 w-8 text-primary" />CarHub</Link>
      {state === 'choose' && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{tx('Who do you want to be in the demo?')}</h1>
          <p className="mt-2 max-w-md text-text-muted">{tx('An example agency with cars, clients and bookings. All invented.')} {tx('No account, no password.')}</p>
          <ul className="mt-7 w-full max-w-md space-y-3 text-start">
            {TYPES.map(({ as: who, word, text, icon: Icon }) => (
              <li key={who}>
                <button type="button" onClick={() => open(who)} className="group flex w-full items-center gap-4 rounded-2xl border border-border bg-surface p-4 text-start transition-colors hover:border-primary focus-visible:border-primary">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-6 w-6" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold">{tx(word)}</span>
                    <span className="block text-sm text-text-muted">{tx(text)}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-text-faint group-hover:text-primary rtl:-scale-x-100" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {state === 'opening' && (
        <div role="status">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
          <h1 className="mt-5 text-2xl font-semibold tracking-tight">{tx('The demo is opening…')}</h1>
          <p className="mt-2 text-text-muted">{tx('An example agency with cars, clients and bookings. All invented.')}</p>
        </div>
      )}
      {state === 'in' && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{tx('You are logged in')}</h1>
          <p className="mt-2 max-w-md text-text-muted">{tx('To see the demo, you are logged out first. Nothing of your agency changes.')}</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/" className="inline-flex min-h-12 items-center rounded-xl border border-border px-6 font-semibold hover:bg-foreground/5">{tx('Back to my agency')}</Link>
            <Button size="lg" onClick={async () => { await api.post('/auth/logout').catch(() => undefined); await open(as); }}>{tx('Log out and see the demo')}</Button>
          </div>
        </>
      )}
      {state === 'failed' && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{tx('The demo did not open')}</h1>
          <p className="mt-2 max-w-md text-text-muted">{tx('Check your internet and try again.')}</p>
          <Button size="lg" className="mt-7" onClick={() => open(as)}>{tx('Try again')}</Button>
        </>
      )}
    </main>
  );
}
