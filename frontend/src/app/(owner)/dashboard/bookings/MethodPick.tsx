"use client";

import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

export const METHODS: [string, string][] = [['CASH', 'Cash'], ['CARD', 'Card'], ['TRANSFER', 'Bank transfer'], ['CHEQUE', 'Cheque']];
export const METHOD_WORD: Record<string, string> = Object.fromEntries(METHODS);

/** How the money is given: one press. */
export function MethodPick({ value, onChange }: { value: string; onChange: (method: string) => void }) {
  const tx = useTx();
  return (
    <div role="radiogroup" aria-label={tx('How?')} className="grid grid-cols-2 gap-2">
      {METHODS.map(([key, word]) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)} className={cn('min-h-11 rounded-xl border px-3 text-sm font-medium', value === key ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface text-foreground hover:border-primary')}>
          {tx(word)}
        </button>
      ))}
    </div>
  );
}
