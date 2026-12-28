"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { ArrowRight, ChevronDown, Mail, MessageCircle, Search } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { useAuth } from '@/lib/contexts/AuthContext';
import { HELP, inWords, parts, type HelpItem, type HelpTopic } from '@/lib/help';
import { cn } from '@/lib/utils';

const TOPICS: HelpTopic[] = ['Start', 'Bookings', 'Money', 'Cars', 'Clients', 'My website', 'Team and safety', 'My rentals'];
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Questions with short steps. Each person sees only what their rights open. */
export function HelpCenter() {
  const tx = useTx();
  const locale = useLocale();
  const { role, can } = useAuth();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  // A link can point at one question: /dashboard/help#car-back
  useEffect(() => {
    const show = () => {
      const id = window.location.hash.slice(1);
      if (!HELP.some((h) => h.id === id)) return;
      setQuery('');
      setOpen(id);
      setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 60);
    };
    show();
    window.addEventListener('hashchange', show);
    return () => window.removeEventListener('hashchange', show);
  }, []);

  const words = plain(query).split(/\s+/).filter(Boolean);
  const text = (h: HelpItem) => plain([h.q, ...h.steps].map((w) => inWords(w, locale)).join(' ').replace(/\{\{([^}]+)\}\}/g, (_, key: string) => tx(key)));
  const items = HELP.filter((h) => !!h.renter === (role === 'RENTER') && can(h.needs) && words.every((w) => text(h).includes(w)));
  const groups = TOPICS.map((topic) => ({ topic, items: items.filter((h) => h.topic === topic) })).filter((g) => g.items.length);

  return (
    <div className="mx-auto max-w-3xl pb-10">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{tx('How can we help?')}</h1>
      <label className="relative mt-5 block">
        <span className="sr-only">{tx('Search')}</span>
        <Search aria-hidden className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tx('For example: invoice, photo, price')}
          className="h-14 w-full rounded-2xl border border-border bg-surface pe-4 ps-12 text-lg text-foreground outline-none placeholder:text-text-faint focus:border-primary focus:ring-2 focus:ring-primary/30"
        />
      </label>

      <div className="mt-8 space-y-9" aria-live="polite">
        {!groups.length && <p className="text-lg text-text-muted">{tx('We did not find this. Write to us, we answer you.')}</p>}
        {groups.map((g) => (
          <section key={g.topic}>
            <h2 className="mb-3 text-lg font-semibold text-foreground">{tx(g.topic)}</h2>
            <ul className="divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-surface">
              {g.items.map((h) => {
                const isOpen = open === h.id || (words.length > 0 && items.length === 1);
                return (
                  <li key={h.id} id={h.id} className="scroll-mt-20">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`${h.id}-steps`}
                      onClick={() => setOpen(isOpen ? null : h.id)}
                      className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-3.5 text-start text-base font-medium text-foreground transition-colors hover:bg-surface-raised"
                    >
                      {inWords(h.q, locale)}
                      <ChevronDown aria-hidden className={cn('h-5 w-5 shrink-0 text-text-muted transition-transform', isOpen && 'rotate-180')} />
                    </button>
                    {isOpen && (
                      <div id={`${h.id}-steps`} className="px-5 pb-6 pt-1">
                        <ol className="space-y-3">
                          {h.steps.map((s, i) => (
                            <li key={i} className="flex gap-3.5 leading-relaxed text-foreground">
                              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold tabular text-primary">{i + 1}</span>
                              <span>{parts(inWords(s, locale)).map((p, n) => (typeof p === 'string' ? p : <strong key={n} className="font-semibold">{tx(p.button)}</strong>))}</span>
                            </li>
                          ))}
                        </ol>
                        <Link href={h.href} className="ms-9.5 mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground transition-colors hover:bg-primary/90">
                          {tx('Take me there')} <ArrowRight aria-hidden className="h-4 w-4 rtl:rotate-180" />
                        </Link>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <section className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface-raised p-5 sm:p-6">
        <div>
          <h2 className="font-semibold text-foreground">{tx('Did you not find it?')}</h2>
          <p className="text-text-muted">{tx('Write to us in English, French or Arabic.')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="https://wa.me/212616880653" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground hover:border-primary"><MessageCircle className="h-4 w-4" />WhatsApp</a>
          <a href="mailto:support@carhub.codes" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground hover:border-primary"><Mail className="h-4 w-4" />{tx('Email')}</a>
        </div>
      </section>
    </div>
  );
}
