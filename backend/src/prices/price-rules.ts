/**
 * The price of a rental, from the price of one day and the rules of the agency.
 * The website of CarHub has the same file (frontend/src/lib/price.ts): what a client
 * reads on the screen is what the server writes on the bill. Change both together.
 */

export type ExtraKind = 'CHILD_SEAT' | 'SECOND_DRIVER' | 'AIRPORT' | 'DELIVERY' | 'FUEL' | 'CLEANING' | 'KM' | 'DAMAGE' | 'FINE' | 'LATE' | 'OTHER';
export type Per = 'DAY' | 'ONCE';

/** Offered to the client, with a price the agency sets once. */
export const OFFERED: ExtraKind[] = ['CHILD_SEAT', 'SECOND_DRIVER', 'AIRPORT', 'DELIVERY'];
/** Everything that can be added to a bill by hand. */
export const EXTRA_KINDS: ExtraKind[] = [...OFFERED, 'FUEL', 'CLEANING', 'KM', 'DAMAGE', 'FINE', 'LATE', 'OTHER'];

export interface Season {
  name: string;
  /** "07-01": the same days every year. */
  from: string;
  to: string;
  /** 20 = 20% more, -10 = 10% less. */
  up: number;
}

export interface PriceRules {
  /** % less from 7 days. */
  weekOff: number;
  /** % less from 30 days. */
  monthOff: number;
  /** % more on Saturday and Sunday. */
  weekendUp: number;
  seasons: Season[];
  /** Kilometers included per day; 0 = no limit. */
  kmPerDay: number;
  /** MAD for each kilometer over the limit. */
  kmPrice: number;
  extras: Partial<Record<ExtraKind, { price: number; per: Per }>>;
}

export const NO_RULES: PriceRules = { weekOff: 0, monthOff: 0, weekendUp: 0, seasons: [], kmPerDay: 0, kmPrice: 0, extras: {} };

const DAY_MS = 86_400_000;
const MONTH_DAY = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const at = (day: string) => new Date(`${day}T00:00:00.000Z`).getTime();
const cents = (n: number) => Math.round(n * 100) / 100;
const between = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : 0;
};

/** What the database holds can be old or incomplete; the rest of the code always gets full rules. */
export function readRules(raw: unknown): PriceRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const extras: PriceRules['extras'] = {};
  for (const kind of OFFERED) {
    const e = (r.extras as Record<string, { price?: unknown; per?: unknown }> | undefined)?.[kind];
    const price = cents(between(e?.price, 0, 100_000));
    if (price > 0) extras[kind] = { price, per: e?.per === 'DAY' ? 'DAY' : 'ONCE' };
  }
  const seasons = (Array.isArray(r.seasons) ? r.seasons : [])
    .filter((s): s is Season => !!s && MONTH_DAY.test(String(s.from)) && MONTH_DAY.test(String(s.to)) && !!Number(s.up))
    .slice(0, 8)
    .map((s) => ({ name: String(s.name ?? '').trim().slice(0, 40), from: s.from, to: s.to, up: Math.round(between(s.up, -90, 300)) }));
  return {
    weekOff: Math.round(between(r.weekOff, 0, 90)),
    monthOff: Math.round(between(r.monthOff, 0, 90)),
    weekendUp: Math.round(between(r.weekendUp, 0, 300)),
    seasons,
    kmPerDay: Math.round(between(r.kmPerDay, 0, 5000)),
    kmPrice: cents(between(r.kmPrice, 0, 1000)),
    extras,
  };
}

export const daysOf = (from: string, to: string) => Math.max(1, Math.round((at(to) - at(from)) / DAY_MS));

const inSeason = (monthDay: string, s: Season) =>
  s.from <= s.to ? monthDay >= s.from && monthDay <= s.to : monthDay >= s.from || monthDay <= s.to;

export interface Quote {
  days: number;
  /** The price without any rule. */
  base: number;
  /** What weekends and seasons add (or take away). */
  busy: number;
  /** % less because the rental is long. */
  off: number;
  /** The same in MAD. */
  saved: number;
  total: number;
}

/** `from` and `to` are days ("2026-07-01"). The day the car comes back is not paid. */
export function quote(pricePerDay: number, from: string, to: string, rules: PriceRules = NO_RULES): Quote {
  const days = daysOf(from, to);
  const base = cents(pricePerDay * days);
  let sum = 0;
  for (let i = 0; i < days; i++) {
    const date = new Date(at(from) + i * DAY_MS);
    const monthDay = date.toISOString().slice(5, 10);
    // Two seasons on the same day: the strongest one counts, never both.
    const season = rules.seasons.filter((s) => inSeason(monthDay, s)).reduce((a, s) => (Math.abs(s.up) > Math.abs(a) ? s.up : a), 0);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6 ? rules.weekendUp : 0;
    sum += (pricePerDay * (100 + season + weekend)) / 100;
  }
  const off = days >= 30 ? Math.max(rules.monthOff, rules.weekOff) : days >= 7 ? rules.weekOff : 0;
  const full = cents(sum);
  // With a rule the price is a whole number of dirhams; without one it stays as it is.
  const total = off || full !== base ? Math.max(1, Math.round((full * (100 - off)) / 100)) : base;
  return { days, base, busy: cents(full - base), off, saved: cents(full - total), total };
}

/** The price of one extra for a whole rental. */
export const extraPrice = (e: { price: number; per: Per }, days: number) => cents(e.per === 'DAY' ? e.price * days : e.price);

/** Kilometers over the limit, and what they cost. */
export function extraKm(kmOut: number, kmIn: number, days: number, rules: PriceRules): { km: number; price: number } {
  const km = rules.kmPerDay ? Math.max(0, kmIn - kmOut - rules.kmPerDay * days) : 0;
  return { km, price: cents(km * rules.kmPrice) };
}
