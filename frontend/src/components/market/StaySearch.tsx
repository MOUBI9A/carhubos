"use client";

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { Search } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { addDays, cityName, todayInMorocco } from '@/lib/site';
import { cn } from '@/lib/utils';

const field =
  'h-14 w-full min-w-0 rounded-xl border border-border bg-surface px-4 text-base font-medium text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

/** Where, from which day, to which day. Three answers are enough to find a car. */
export function StaySearch({
  from,
  to,
  city,
  cities,
  busy,
  onSearch,
  className,
}: {
  from: string;
  to: string;
  city?: string;
  /** Without cities the question "where" is not asked (website of one agency). */
  cities?: { name: string }[];
  busy?: boolean;
  onSearch: (search: { city?: string; from: string; to: string }) => void;
  className?: string;
}) {
  const tx = useTx();
  const locale = useLocale();
  const [form, setForm] = useState({ city: city ?? '', from, to });
  const today = todayInMorocco();

  const setFrom = (value: string) => {
    if (!value) return;
    // The car cannot come back before it leaves: keep the same number of days.
    setForm((f) => ({ ...f, from: value, to: f.to > value ? f.to : addDays(value, 3) }));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSearch({ city: form.city || undefined, from: form.from, to: form.to });
      }}
      className={cn(
        'grid gap-3 rounded-2xl bg-surface p-4 text-start text-foreground shadow-[0_18px_50px_-24px_rgba(26,25,35,.55)] ring-1 ring-hairline sm:p-5',
        cities ? 'sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_auto]' : 'sm:grid-cols-[1fr_1fr_auto]',
        className,
      )}
    >
      {cities && (
        <label className="grid gap-1.5 text-sm font-medium sm:col-span-2 lg:col-span-1">
          {tx('City')}
          <select value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} className={field}>
            <option value="">{tx('All of Morocco')}</option>
            {cities.map((c) => (
              <option key={c.name} value={c.name}>{cityName(c.name, locale)}</option>
            ))}
          </select>
        </label>
      )}
      <label className="grid gap-1.5 text-sm font-medium">
        {tx('The car leaves')}
        <input type="date" required min={today} value={form.from} onChange={(e) => setFrom(e.target.value)} className={field} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        {tx('The car comes back')}
        <input
          type="date"
          required
          min={addDays(form.from, 1)}
          max={addDays(form.from, 90)}
          value={form.to}
          onChange={(e) => e.target.value && setForm((f) => ({ ...f, to: e.target.value }))}
          className={field}
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="inline-flex h-14 items-center justify-center gap-2 self-end rounded-xl bg-primary px-7 text-base font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60 sm:col-span-full lg:col-span-1"
      >
        <Search className="h-5 w-5" />
        {tx('Show the cars')}
      </button>
    </form>
  );
}
