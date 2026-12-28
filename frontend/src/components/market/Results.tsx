"use client";

import { useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTx } from '@/i18n/tx';
import { KIND_WORD, type MarketResult } from '@/lib/site';
import { cn } from '@/lib/utils';
import { CarCard } from './CarCard';
import { KindIcon } from './KindIcon';

/** Every choice lives in the address, so a search can be shared and "back" works. */
export function useSearchAddress() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [busy, start] = useTransition();
  const go = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries({ page: undefined, ...changes })) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    start(() => router.push(`${pathname}?${next}`, { scroll: false }));
  };
  return { go, busy, value: (key: string) => params.get(key) ?? '' };
}

const chip = 'inline-flex min-h-11 items-center gap-2.5 whitespace-nowrap rounded-xl border px-4 text-sm font-medium transition-colors';
const on = 'border-primary bg-primary text-primary-foreground';
const off = 'border-border bg-surface text-foreground hover:border-primary';
const pick = 'h-11 rounded-xl border border-border bg-surface px-3 text-sm font-medium outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

export function KindChoice({ types, value, onChange }: { types: MarketResult['types']; value: string; onChange: (type?: string) => void }) {
  const tx = useTx();
  const shown = types.filter((t) => t.count > 0 || t.type === value);
  if (shown.length < 2 && !value) return null;
  return (
    <div role="group" aria-label={tx('Kind of car')} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
      <button type="button" aria-pressed={!value} onClick={() => onChange(undefined)} className={cn(chip, !value ? on : off)}>{tx('All')}</button>
      {shown.map(({ type, count }) => {
        const active = value === type;
        return (
          <button key={type} type="button" aria-pressed={active} onClick={() => onChange(active ? undefined : type)} className={cn(chip, active ? on : off, active && '[&_.fill-surface]:fill-primary')}>
            <KindIcon kind={type} className="h-5 w-auto" />
            {tx(KIND_WORD[type])}
            <span className={active ? 'opacity-80' : 'text-text-muted'}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SmallChoices({ value, go }: { value: (key: string) => string; go: (changes: Record<string, string | undefined>) => void }) {
  const tx = useTx();
  return (
    <div className="flex flex-wrap gap-2">
      <select aria-label={tx('Gearbox')} value={value('gearbox')} onChange={(e) => go({ gearbox: e.target.value })} className={pick}>
        <option value="">{tx('Any gearbox')}</option>
        <option value="MANUAL">{tx('Manual')}</option>
        <option value="AUTOMATIC">{tx('Automatic')}</option>
      </select>
      <select aria-label={tx('Highest price')} value={value('maxPrice')} onChange={(e) => go({ maxPrice: e.target.value })} className={pick}>
        <option value="">{tx('Any price')}</option>
        {[300, 400, 600, 1000, 2000].map((p) => (
          <option key={p} value={p}>{`≤ ${p} ${tx('MAD')}`}</option>
        ))}
      </select>
      <select aria-label={tx('Order')} value={value('sort')} onChange={(e) => go({ sort: e.target.value })} className={pick}>
        <option value="">{tx('Cheapest first')}</option>
        <option value="price-high">{tx('Most expensive first')}</option>
        <option value="new">{tx('Newest first')}</option>
      </select>
    </div>
  );
}

export function CarGrid({ result, own, busy, onPage, empty }: { result: MarketResult; own?: boolean; busy: boolean; onPage: (page: number) => void; empty: React.ReactNode }) {
  const tx = useTx();
  if (!result.items.length) return <>{empty}</>;
  return (
    <div className={cn('transition-opacity', busy && 'opacity-50')} aria-busy={busy}>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
        {result.items.map((car) => (
          <li key={car.id}><CarCard car={car} stay={result} own={own} /></li>
        ))}
      </ul>
      {result.pages > 1 && (
        <nav aria-label={tx('Pages')} className="mt-10 flex flex-wrap justify-center gap-2">
          {Array.from({ length: result.pages }, (_, i) => i + 1).map((p) => (
            <button key={p} type="button" aria-current={p === result.page ? 'page' : undefined} onClick={() => onPage(p)} className={cn(chip, 'min-w-11 justify-center', p === result.page ? on : off)}>{p}</button>
          ))}
        </nav>
      )}
    </div>
  );
}
