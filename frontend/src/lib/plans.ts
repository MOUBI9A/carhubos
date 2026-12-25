import type { Tx } from '@/i18n/dictionary';

export interface PlanInfo {
  id: string;
  key: string;
  name: string;
  priceMonthly: number;
  currency: string;
  maxCars: number | null;
  maxStaff: number | null;
  maxBookingsPerMonth: number | null;
  maxEmails: number | null;
  maxWhatsapp: number | null;
  maxAi: number | null;
  maxStorageMb: number | null;
  features: string[];
  sortOrder: number;
}
/** Promised, but the service behind it is not connected yet. */
export interface Soon {
  whatsapp: boolean;
  ai: boolean;
}

/** Twelve months for the price of ten. The server counts with the same rule. */
export const priceOf = (monthly: number, months: 1 | 12) => (months === 12 ? monthly * 10 : monthly);

export const PLAN_FOR: Record<string, string> = {
  FREE: 'To try CarHub with a few cars.',
  MINI: 'For one person with a small fleet.',
  STARTER: 'For a small agency that is starting.',
  PRO: 'For an agency that is growing.',
  BUSINESS: 'For a large fleet or several branches.',
};

/** "200 MB", "3 GB"; in French "200 Mo", "3 Go". */
export const space = (mb: number, locale: string) =>
  new Intl.NumberFormat(locale === 'ar' ? 'ar-MA-u-nu-latn' : locale, { style: 'unit', unit: mb >= 1000 ? 'gigabyte' : 'megabyte', maximumFractionDigits: 1 }).format(mb >= 1000 ? mb / 1000 : mb);

type LimitKey = 'maxCars' | 'maxStaff' | 'maxBookingsPerMonth' | 'maxEmails' | 'maxStorageMb' | 'maxWhatsapp' | 'maxAi';
export interface PlanRow {
  label: string;
  soon?: boolean;
  /** Text in the table, or yes / no. */
  value: (plan: PlanInfo) => string | boolean;
}

/** One line of the comparison for each thing a plan gives. */
export function planRows(tx: Tx, number: (n: number) => string, soon: Soon, locale: string): PlanRow[] {
  const limit = (key: LimitKey, label: string, more: Partial<PlanRow> = {}): PlanRow => ({
    label,
    value: (p) => (p[key] === null ? tx('No limit') : p[key] === 0 ? false : key === 'maxStorageMb' ? space(p[key]!, locale) : number(p[key]!)),
    ...more,
  });
  const has = (feature: string, label: string): PlanRow => ({ label, value: (p) => p.features.includes(feature) });
  return [
    limit('maxCars', 'Cars'),
    limit('maxStaff', 'People in the team'),
    limit('maxBookingsPerMonth', 'Bookings each month'),
    limit('maxEmails', 'Automatic emails each month'),
    limit('maxStorageMb', 'Space for photos, videos and papers'),
    limit('maxWhatsapp', 'Automatic WhatsApp messages each month', { soon: soon.whatsapp }),
    limit('maxAi', 'Photos checked by AI each month', { soon: soon.ai }),
    has('own_domain', 'Your own domain (www.my-agency.ma)'),
    has('no_branding', 'Website without the name CarHub'),
    has('hub', 'Lend and borrow cars with partner agencies'),
    has('api_access', 'Connect your own tools'),
    has('priority_support', 'Your questions first'),
  ];
}

export const IN_EVERY_PLAN = ['Website and marketplace', 'Contracts signed on the phone', 'Client score and blacklist', 'Prices, extra costs and fines', 'Clients and cars from Excel', 'App on the phone, with alerts', 'Your data to download'];
