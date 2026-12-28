"use client";

import { cn } from '@/lib/utils';

export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className="inline-flex min-h-11 min-w-14 shrink-0 items-center justify-center rounded-full disabled:opacity-50">
      <span className={cn('flex h-7 w-12 items-center rounded-full p-0.5 transition-colors', on ? 'bg-primary' : 'bg-text-faint/40')}>
        <span className={cn('h-6 w-6 rounded-full bg-white shadow-sm transition-transform', on && 'translate-x-5 rtl:-translate-x-5')} />
      </span>
    </button>
  );
}
