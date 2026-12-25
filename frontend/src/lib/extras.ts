import type { Tx } from '@/i18n/dictionary';
import type { ExtraKind } from './price';

export interface BookingExtra {
  id: string;
  kind: ExtraKind;
  label: string | null;
  amount: number;
}

export const EXTRA_WORD: Record<ExtraKind, string> = {
  CHILD_SEAT: 'Child seat',
  SECOND_DRIVER: 'Second driver',
  AIRPORT: 'Car at the airport',
  DELIVERY: 'Car at the door',
  FUEL: 'Missing fuel',
  CLEANING: 'Cleaning',
  KM: 'Extra kilometers',
  DAMAGE: 'Damage',
  FINE: 'Traffic fine',
  LATE: 'Late days',
  OTHER: 'Other cost',
};

/** One line of the bill in the reader's words: "Extra kilometers (200 km)". */
export function extraTitle(e: { kind: string; label?: string | null }, tx: Tx): string {
  const word = tx(EXTRA_WORD[e.kind as ExtraKind] ?? 'Other cost');
  if (!e.label) return word;
  if (e.kind === 'KM') return `${word} (${e.label} km)`;
  if (e.kind === 'LATE') return `${word} (${e.label})`;
  return e.kind === 'OTHER' ? e.label : `${word}, ${e.label}`;
}

/** Fuel is saved in eighths of the tank; people read it in quarters. */
export const FUEL_STEPS: [number, string][] = [[0, 'Empty'], [2, '¼'], [4, '½'], [6, '¾'], [8, 'Full']];
export const fuelWord = (level: number, tx: Tx) => tx(FUEL_STEPS.reduce((a, s) => (Math.abs(s[0] - level) < Math.abs(a[0] - level) ? s : a))[1]);
