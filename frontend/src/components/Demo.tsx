"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Eye, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { DEMO_HOME as HOME, DEMO_STOP, demoStop, type DemoRole, type DemoStop } from '@/lib/demo';
import { cn } from '@/lib/utils';

/** What a visitor should not miss. Only the pages this person may open are shown. */
const FIRST: { label: string; href: string; right: string }[] = [
  { label: 'Calendar', href: '/dashboard/bookings', right: 'booking.view' },
  { label: 'Cars', href: '/dashboard/fleet', right: 'fleet.view' },
  { label: 'Condition reports', href: '/dashboard/guardian', right: 'booking.view' },
  { label: 'Money', href: '/dashboard/erp', right: 'finance.view' },
  { label: 'Old rentals', href: '/dashboard/old-rentals', right: 'customer.view' },
  { label: 'My website', href: '/dashboard/website', right: 'settings.manage' },
];

/** The same for the client, who has other pages and no rights of an agency. */
const FIRST_CLIENT = [
  { label: 'My rentals', href: '/portal/history' },
  { label: 'Book', href: '/portal/book' },
];

const WORD: Record<DemoRole, string> = { OWNER: 'Owner', AGENT: 'Agent', RENTER: 'Client' };

/** The demo ends, and the page starts clean: nothing of the example stays in the memory of the browser. */
async function leave(to: string) {
  await api.post('/auth/logout').catch(() => undefined);
  window.location.assign(to);
}

/** The line at the top of every page of the public demo, and the window that says why nothing is saved. */
export function Demo() {
  const tx = useTx();
  const pathname = usePathname();
  const { user, role, can } = useAuth();
  const [why, setWhy] = useState<DemoStop | null>(null);
  const [going, setGoing] = useState('');
  const on = !!user?.demo;

  useEffect(() => {
    if (!on) return;
    const hear = (e: Event) => setWhy((e as CustomEvent<DemoStop>).detail);
    // The people in the example are invented, but a phone number can belong to somebody.
    const press = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href^="tel:"], a[href^="mailto:"], a[href*="wa.me/"], a[href*="whatsapp.com/"]');
      if (!link) return;
      e.preventDefault();
      e.stopPropagation();
      demoStop('call');
    };
    window.addEventListener(DEMO_STOP, hear);
    document.addEventListener('click', press, true);
    return () => {
      window.removeEventListener(DEMO_STOP, hear);
      document.removeEventListener('click', press, true);
    };
  }, [on]);

  if (!on) return null;

  const go = (name: string, work: () => Promise<unknown>) => {
    setGoing(name);
    void work().catch(() => setGoing(''));
  };
  const be = (as: DemoRole) => as !== role && go(as, async () => {
    await api.post('/auth/demo', { as });
    window.location.assign(HOME[as]);
  });
  const close = () => {
    setWhy(null);
    // The form behind it could not be saved: it closes too, or it would show an error.
    setTimeout(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 0);
  };
  const first = Object.values<string>(HOME).includes(pathname);
  // A client does not open an agency: the way out of the example is the list of cars to rent.
  const client = role === 'RENTER';
  const out = () => go('signup', () => leave(client ? '/cars' : '/signup'));
  const said = client
    ? { title: 'Nothing is saved in the demo', text: 'This is an example of the page of a client. You can look at everything, but nothing is saved or sent.', button: 'See the cars to rent' }
    : why === 'call'
      ? { title: 'These people are invented', text: 'In your own agency this button calls or writes to your client.', button: 'Create my agency for free' }
      : { title: 'This works in your own agency', text: 'You are in the demo, so nothing is saved. Your own agency is free, and it is ready in a few minutes.', button: 'Create my agency for free' };

  return (
    <>
      <section aria-label={tx('This is the demo')} className="mb-6 rounded-2xl border border-primary/25 bg-primary/[0.07] p-3 ps-4 sm:p-4 sm:ps-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <p className={cn('flex min-w-0 flex-1 items-center gap-2.5 text-sm text-foreground', first && 'basis-56')}>
            <Eye className="h-5 w-5 shrink-0 text-primary" />
            <span><b className="font-semibold">{tx('This is the demo')}</b><span className={first ? '' : 'max-sm:hidden'}>. {tx('Open everything. Nothing is saved.')}</span></span>
          </p>
          <div className={cn('flex items-center gap-2', first && 'max-sm:w-full')}>
            <Button className={cn(first ? 'max-sm:flex-1' : 'max-sm:h-10 max-sm:px-4')} isLoading={going === 'signup'} onClick={out}>{client ? tx('See the cars to rent') : first ? tx('Create my agency for free') : <><span className="sm:hidden">{tx('Create my agency')}</span><span className="max-sm:hidden">{tx('Create my agency for free')}</span></>}</Button>
            <button type="button" onClick={() => go('leave', () => leave('/landing'))} aria-label={tx('Leave the demo')} title={tx('Leave the demo')} className={cn(!first && 'max-sm:hidden', 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-text-muted hover:text-foreground')}>
              <LogOut className="h-5 w-5 rtl:-scale-x-100" />
            </button>
          </div>
        </div>
        {first && (
          <div className="mt-3 flex flex-col gap-3 border-t border-primary/15 pt-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Phones: one line to slide, so the first page of the example starts higher. */}
            <div className="flex items-center gap-2 max-sm:-mx-1 max-sm:overflow-x-auto max-sm:px-1 max-sm:[scrollbar-width:none] sm:flex-wrap max-sm:[&::-webkit-scrollbar]:hidden">
              <span className="shrink-0 text-sm text-text-muted">{tx('Look first at')}</span>
              {(role === 'RENTER' ? FIRST_CLIENT : FIRST.filter((f) => can(f.right))).map((f) => <Link key={f.href} href={f.href} className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full border border-border bg-surface px-3.5 text-sm font-medium text-foreground hover:border-primary">{tx(f.label)}</Link>)}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <span className="text-sm text-text-muted">{tx('See it as')}</span>
              <div role="group" aria-label={tx('See it as')} className="inline-flex rounded-xl border border-border bg-surface p-1">
                {(Object.keys(HOME) as DemoRole[]).map((as) => (
                  <button key={as} type="button" aria-pressed={role === as} disabled={!!going} onClick={() => be(as)} className={cn('min-h-10 rounded-lg px-3 text-sm sm:px-4 font-semibold transition-colors', role === as ? 'bg-primary text-primary-foreground' : 'text-text-muted hover:text-foreground')}>{tx(WORD[as])}</button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      <Modal isOpen={!!why} onClose={close} size="sm" title={tx(said.title)}>
        <p className="text-base text-foreground">{tx(said.text)}</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse">
          <Button className="sm:flex-1" isLoading={going === 'signup'} onClick={out}>{tx(said.button)}</Button>
          <Button variant="outline" className="sm:flex-1" onClick={close}>{tx('Keep looking')}</Button>
        </div>
      </Modal>
    </>
  );
}
