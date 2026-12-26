"use client";

import { useId } from 'react';
import { useTx } from '@/i18n/tx';
import type { ExtraKind } from '@/lib/price';
import { cn } from '@/lib/utils';

const field = 'mt-1 h-11 w-full rounded-xl border border-border bg-surface px-3 text-base text-foreground outline-none placeholder:text-text-faint focus:border-primary sm:text-sm';

/** The places agencies give cars most often, one press each; the extra cost that goes with them. */
export const QUICK_PLACES: { word: string; extra: ExtraKind }[] = [
  { word: 'Airport', extra: 'AIRPORT' },
  { word: 'Hotel', extra: 'DELIVERY' },
  { word: 'Home of the client', extra: 'DELIVERY' },
];

/** "14:30, Mohammed V airport", or nothing when the car is simply given at the agency with no hour. */
export const whereAndWhen = (time?: string | null, place?: string | null) => [time, place].filter(Boolean).join(', ');

/**
 * One hour and one place: where the car is given, or where it comes back.
 * An empty place means "at the agency", so most bookings need no typing at all.
 */
export function PlaceAndHour({ what, hint, place, time, onPlace, onTime, onQuick }: {
  /** "The car is given" / "The car comes back". */
  what: string;
  /** One quiet line under the title. */
  hint?: string;
  place: string;
  time: string;
  onPlace: (value: string) => void;
  onTime: (value: string) => void;
  /** A quick place was pressed (the new-booking window ticks the extra cost that goes with it). */
  onQuick?: (extra: ExtraKind) => void;
}) {
  const tx = useTx();
  const id = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-semibold text-foreground">{tx(what)}</legend>
      {hint && <p className="text-sm text-text-muted">{tx(hint)}</p>}
      <div className="mt-1 grid grid-cols-[7.5rem_1fr] gap-3">
        <label htmlFor={`${id}-t`} className="block text-sm text-text-muted">
          {tx('Hour')}
          <input id={`${id}-t`} type="time" value={time} onChange={(e) => onTime(e.target.value)} className={field} />
        </label>
        <label htmlFor={`${id}-p`} className="block min-w-0 text-sm text-text-muted">
          {tx('Place')}
          <input id={`${id}-p`} dir="auto" value={place} maxLength={120} autoComplete="off" placeholder={tx('At the agency')} onChange={(e) => onPlace(e.target.value)} className={field} />
        </label>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {QUICK_PLACES.map(({ word, extra }) => {
          const text = tx(word);
          const on = place.trim().toLowerCase().startsWith(text.toLowerCase());
          return (
            <button
              key={word}
              type="button"
              aria-pressed={on}
              onClick={() => {
                onPlace(on ? '' : text);
                if (!on) onQuick?.(extra);
              }}
              className={cn('h-10 rounded-lg border px-3 text-sm font-medium transition-colors', on ? 'border-primary bg-primary/10 text-primary' : 'border-border text-text-muted hover:text-foreground')}
            >
              {text}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
