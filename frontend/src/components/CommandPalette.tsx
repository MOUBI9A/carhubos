"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowRight, CalendarPlus, CircleHelp, Search } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useAuth } from '@/lib/contexts/AuthContext';
import { isAppPath } from '@/lib/theme';
import { HELP, inWords } from '@/lib/help';
import { navFor } from '@/lib/nav';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

const OPEN_EVENT = 'carhub:search';

/** Opens the search box from anywhere (menu button, phone header, Ctrl/Cmd + K). */
export const openCommandPalette = () => window.dispatchEvent(new Event(OPEN_EVENT));

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

interface Row {
  id: string;
  label: string;
  hint?: string;
  icon: React.ElementType;
  href: string;
}

/** One box to find a page, a car, a client or a booking. Only shows what this person may open. */
export function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const { role, viewer, can } = useAuth();
  const tx = useTx();
  const locale = useLocale();
  const enabled = !!role && isAppPath(pathname);

  useEffect(() => {
    if (!enabled) return;
    const show = () => {
      setQuery('');
      setCursor(0);
      setIsOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener(OPEN_EVENT, show);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(OPEN_EVENT, show);
      document.removeEventListener('keydown', onKey);
    };
  }, [enabled]);

  const rows = useMemo<Row[]>(() => {
    if (!role) return [];
    const staff = can('booking.view');
    const text = query.trim();
    const all: Row[] = [
      ...(can('booking.create') && role !== 'ROOT_ADMIN'
        ? [{ id: 'new-booking', label: tx('New booking'), icon: CalendarPlus, href: '/dashboard/bookings?new=1' }]
        : []),
      ...navFor(viewer).flatMap((s) =>
        s.pages.map((p) => ({
          id: p.href,
          label: tx(p.label),
          hint: s.pages.length > 1 ? tx(s.label) : undefined,
          icon: p.icon,
          href: p.href,
        })),
      ),
    ];
    const found = text ? all.filter((r) => plain(`${r.label} ${r.hint ?? ''}`).includes(plain(text))) : all;
    // "How do I…" questions come after the pages.
    if (text.length >= 3 && role !== 'ROOT_ADMIN') {
      const words = plain(text).split(/\s+/);
      const home = role === 'RENTER' ? '/portal/help' : '/dashboard/help';
      for (const h of HELP.filter((x) => !!x.renter === (role === 'RENTER') && can(x.needs)))
        if (words.every((w) => plain(inWords(h.q, locale)).includes(w))) found.push({ id: `help-${h.id}`, label: inWords(h.q, locale), hint: tx('Help'), icon: CircleHelp, href: `${home}#${h.id}` });
    }
    if (staff && text.length >= 2) {
      found.push({
        id: 'search',
        label: `${tx('Search cars, clients and bookings for')} “${text}”`,
        icon: Search,
        href: `/dashboard/search?q=${encodeURIComponent(text)}`,
      });
    }
    return found;
  }, [role, viewer, can, query, tx, locale]);

  useEffect(() => setCursor(0), [query]);
  useEffect(() => {
    listRef.current?.children[cursor]?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  if (!isOpen || !enabled) return null;

  const close = () => setIsOpen(false);
  const go = (row?: Row) => {
    if (!row) return;
    close();
    router.push(row.href);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, rows.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(rows[cursor]);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-start justify-center px-4 pt-[10vh]" onKeyDown={onKeyDown}>
      <div className="absolute inset-0 bg-black/40" onClick={close} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tx('Search')}
        className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-hairline bg-surface shadow-xl"
      >
        <div className="flex items-center gap-3 border-b border-hairline px-4">
          <Search className="h-5 w-5 shrink-0 text-text-faint" />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="palette-rows"
            aria-activedescendant={rows[cursor] ? `palette-${cursor}` : undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tx('Find a page, a car, a client…')}
            className="h-14 w-full bg-transparent text-base text-foreground outline-none placeholder:text-text-faint"
          />
        </div>
        <ul ref={listRef} id="palette-rows" role="listbox" aria-label={tx('Search')} className="max-h-[55vh] overflow-y-auto p-2">
          {rows.map((row, i) => (
            <li
              key={row.id}
              id={`palette-${i}`}
              role="option"
              aria-selected={i === cursor}
              onMouseMove={() => setCursor(i)}
              onClick={() => go(row)}
              className={cn(
                'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm',
                i === cursor ? 'bg-primary/10 text-primary' : 'text-foreground',
              )}
            >
              <row.icon className="h-5 w-5 shrink-0" strokeWidth={1.8} />
              <span dir="auto" className="min-w-0 flex-1 truncate font-medium">{row.label}</span>
              {row.hint && <span className="shrink-0 text-xs text-text-faint">{row.hint}</span>}
              <ArrowRight className={cn('h-4 w-4 shrink-0 rtl:rotate-180', i !== cursor && 'invisible')} />
            </li>
          ))}
          {rows.length === 0 && <li className="px-3 py-8 text-center text-sm text-text-muted">{tx('Nothing found')}</li>}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
