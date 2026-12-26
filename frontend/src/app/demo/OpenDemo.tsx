"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';

/** Opens the example agency by itself. Somebody who is logged in for real is asked first. */
export function OpenDemo() {
  const tx = useTx();
  const [state, setState] = useState<'opening' | 'in' | 'failed'>('opening');
  const started = useRef(false);

  const open = useCallback(async () => {
    setState('opening');
    const as = new URLSearchParams(window.location.search).get('as') === 'agent' ? 'AGENT' : 'OWNER';
    try {
      await api.post('/auth/demo', { as });
      window.location.replace(as === 'AGENT' ? '/agent' : '/dashboard');
    } catch (err) {
      setState((err as { response?: { data?: { code?: string } } }).response?.data?.code === 'ALREADY_IN' ? 'in' : 'failed');
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void open();
  }, [open]);

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center text-foreground">
      <div className="absolute end-6 top-6"><LocaleSwitcher variant="pills" /></div>
      <Link href="/landing" className="mb-10 flex items-center gap-2 font-display text-xl"><BrandMark className="h-8 w-8 text-primary" />CarHub</Link>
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
            <Button size="lg" onClick={async () => { await api.post('/auth/logout').catch(() => undefined); await open(); }}>{tx('Log out and see the demo')}</Button>
          </div>
        </>
      )}
      {state === 'failed' && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{tx('The demo did not open')}</h1>
          <p className="mt-2 max-w-md text-text-muted">{tx('Check your internet and try again.')}</p>
          <Button size="lg" className="mt-7" onClick={open}>{tx('Try again')}</Button>
        </>
      )}
    </main>
  );
}
