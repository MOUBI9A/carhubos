"use client";

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { useDates } from '@/lib/useDates';

/** Today in Morocco, "2026-12-25". */
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date());
const move = (month: string, by: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 15)).toISOString().slice(0, 7);
const arrow = 'flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-raised hover:text-foreground disabled:opacity-30';

/** ‹ December 2026 ›. `first` is the oldest month with something in it. */
export function MonthSwitch({ month, first, onChange }: { month: string; first?: string; onChange: (month: string) => void }) {
  const tx = useTx();
  const dates = useDates();
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => onChange(move(month, -1))} disabled={!!first && month <= first} aria-label={tx('The month before')} className={arrow}><ChevronLeft className="h-5 w-5 rtl:rotate-180" /></button>
      <h2 aria-live="polite" className="min-w-40 text-center text-base font-semibold text-foreground first-letter:uppercase">{dates.month(`${month}-15`)}</h2>
      <button type="button" onClick={() => onChange(move(month, 1))} disabled={month >= today().slice(0, 7)} aria-label={tx('The month after')} className={arrow}><ChevronRight className="h-5 w-5 rtl:rotate-180" /></button>
    </div>
  );
}
