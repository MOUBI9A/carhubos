/** Client care: what an agency chose, the loyalty levels, and which day is a special day. No database here. */

export const AUTO_KINDS = ['CHECK_IN', 'BIRTHDAY', 'SPECIAL_DAY', 'COME_BACK', 'LEVEL'] as const;
export type AutoKind = (typeof AUTO_KINDS)[number];
/** A question about the car they have now is service. Everything else is a wish or an offer: only after a yes. */
export const NEEDS_YES = (kind: string) => kind !== 'CHECK_IN';

export const KNOWN_DAYS = ['NEW_YEAR', 'AMAZIGH_YEAR', 'RAMADAN', 'EID_FITR', 'EID_ADHA', 'SUMMER'] as const;
export type KnownDay = (typeof KNOWN_DAYS)[number];

export interface Level {
  /** From this number of finished rentals… */
  rentals: number;
  /** …the client pays this much less, in %. */
  off: number;
}
export interface OwnDay {
  name: string;
  /** "05-01": the same day every year. */
  on: string;
}
export interface CareSettings {
  auto: Record<AutoKind, boolean>;
  birthdayOff: number;
  comeBackDays: number;
  comeBackOff: number;
  /** How long a gift can be used. */
  giftDays: number;
  days: KnownDay[];
  ownDays: OwnDay[];
  loyalty: boolean;
  levels: Level[];
}

export const START: CareSettings = {
  auto: { CHECK_IN: false, BIRTHDAY: false, SPECIAL_DAY: false, COME_BACK: false, LEVEL: false },
  birthdayOff: 10,
  comeBackDays: 90,
  comeBackOff: 10,
  giftDays: 30,
  days: ['NEW_YEAR', 'EID_FITR', 'EID_ADHA'],
  ownDays: [],
  loyalty: false,
  levels: [{ rentals: 3, off: 5 }, { rentals: 6, off: 10 }, { rentals: 12, off: 15 }],
};

export const MONTH_DAY = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const MAX_OFF = 50;
const whole = (v: unknown, min: number, max: number, other: number) => {
  const n = Math.round(Number(v));
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : other;
};

/** What the database holds can be old or incomplete; the rest of the code always gets full settings. */
export function readCare(raw: unknown): CareSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof CareSettings, unknown>>;
  const auto = (r.auto ?? {}) as Record<string, unknown>;
  const levels = (Array.isArray(r.levels) ? (r.levels as Partial<Level>[]) : START.levels)
    .map((l) => ({ rentals: whole(l?.rentals, 0, 500, 0), off: whole(l?.off, 1, MAX_OFF, 0) }))
    .filter((l) => l.rentals && l.off)
    .sort((a, b) => a.rentals - b.rentals)
    .filter((l, i, all) => !i || l.rentals > all[i - 1].rentals)
    .slice(0, 3);
  return {
    auto: Object.fromEntries(AUTO_KINDS.map((k) => [k, auto[k] === true])) as Record<AutoKind, boolean>,
    birthdayOff: whole(r.birthdayOff, 0, MAX_OFF, START.birthdayOff),
    comeBackDays: whole(r.comeBackDays, 30, 730, START.comeBackDays),
    comeBackOff: whole(r.comeBackOff, 0, MAX_OFF, START.comeBackOff),
    giftDays: whole(r.giftDays, 7, 365, START.giftDays),
    days: Array.isArray(r.days) ? KNOWN_DAYS.filter((d) => (r.days as unknown[]).includes(d)) : START.days,
    ownDays: (Array.isArray(r.ownDays) ? (r.ownDays as Partial<OwnDay>[]) : [])
      .map((d) => ({ name: plain(d?.name, 60), on: String(d?.on ?? '') }))
      .filter((d) => d.name && MONTH_DAY.test(d.on))
      .slice(0, 6),
    loyalty: r.loyalty === true,
    levels,
  };
}

/** Text typed by an agency goes out under the name of CarHub: words only, no links and no code. */
export function plain(text: string | null | undefined, max: number): string {
  return (typeof text === 'string' ? text : '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, ' ')
    .replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|info|ma|fr|io|co|me|ly|app|dev|xyz|site|shop|online|link|top)\b\S*/gi, ' ')
    .replace(/[<>]/g, ' ')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n\s*/g, '\n')
    .trim()
    .slice(0, max);
}

/** The level of a client, and how far the next one is. */
export function levelOf(rentals: number, care: Pick<CareSettings, 'loyalty' | 'levels'>): { level: number; off: number; next: { rentals: number; off: number } | null } {
  if (!care.loyalty) return { level: 0, off: 0, next: null };
  const level = care.levels.filter((l) => rentals >= l.rentals).length;
  const next = care.levels[level];
  return { level, off: level ? care.levels[level - 1].off : 0, next: next ? { rentals: next.rentals - rentals, off: next.off } : null };
}

const islamic = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { month: 'numeric', day: 'numeric', timeZone: 'UTC' });

/**
 * Is this day ("2027-03-10") a special day? The feasts follow the moon and Morocco often starts one day after the
 * calculated calendar, so the wish goes out one day after it: never too early, and still inside the feast.
 */
export function knownDaysOn(day: string): KnownDay[] {
  const found: KnownDay[] = [];
  const md = day.slice(5);
  if (md === '01-01') found.push('NEW_YEAR');
  if (md === '01-14') found.push('AMAZIGH_YEAR');
  if (md === '06-15') found.push('SUMMER');
  const before = new Date(new Date(`${day}T12:00:00.000Z`).getTime() - 86_400_000);
  const part = Object.fromEntries(islamic.formatToParts(before).map((p) => [p.type, p.value]));
  if (part.day === '1' && part.month === '9') found.push('RAMADAN');
  if (part.day === '1' && part.month === '10') found.push('EID_FITR');
  if (part.day === '10' && part.month === '12') found.push('EID_ADHA');
  return found;
}

/** Everything this agency celebrates on this day: `key` says which, `name` only for a day of its own. */
export function daysOn(day: string, care: CareSettings): { key: string; name?: string }[] {
  return [
    ...knownDaysOn(day).filter((d) => care.days.includes(d)).map((key) => ({ key })),
    ...care.ownDays.filter((d) => d.on === day.slice(5)).map((d) => ({ key: `OWN:${d.on}`, name: d.name })),
  ];
}

/** Somebody born on 29 February is not forgotten in the other years. */
export function birthdaysOn(day: string): string[] {
  const md = day.slice(5);
  const year = Number(day.slice(0, 4));
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return md === '02-28' && !leap ? ['02-28', '02-29'] : [md];
}

/** A price with a discount is a whole number of dirhams, like the other rules of the price list. */
export const lessOff = (total: number, percent: number) => (percent > 0 ? Math.max(1, Math.round((total * (100 - Math.min(percent, MAX_OFF))) / 100)) : total);
