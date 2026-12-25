"use client";

import { createContext, useContext, useId } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

/** Which part of the booking window is open. One at a time, so the window stays short. */
export const OpenPart = createContext<{ open: string | null; toggle: (name: string) => void }>({ open: null, toggle: () => undefined });

/**
 * One line of the booking window: what it is and how it stands ("Contract: signed").
 * Pressing it shows the buttons.
 */
export function Part({ name, title, status, tone = 'plain', children }: { name: string; title: string; status: React.ReactNode; tone?: 'done' | 'todo' | 'plain'; children: React.ReactNode }) {
  const tx = useTx();
  const id = useId();
  const { open, toggle } = useContext(OpenPart);
  const shown = open === name;
  return (
    <section aria-label={tx(title)}>
      <h3>
        <button type="button" aria-expanded={shown} aria-controls={id} onClick={() => toggle(name)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-surface-raised">
          <span className="text-sm font-semibold text-foreground">{tx(title)}</span>
          <span className={cn('ms-auto flex min-w-0 items-center gap-1.5 text-end text-sm', tone === 'done' ? 'font-medium text-success' : tone === 'todo' ? 'font-medium text-warning' : 'text-text-muted')}>
            {tone === 'done' && <Check className="h-4 w-4 shrink-0" />}
            {status}
          </span>
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-text-faint transition-transform', shown && 'rotate-180')} />
        </button>
      </h3>
      <div id={id} hidden={!shown} className="px-4 pb-4">
        {shown && children}
      </div>
    </section>
  );
}
