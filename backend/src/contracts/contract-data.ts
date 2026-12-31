import type { Prisma } from '@prisma/client';
import { hasIdNumber, idForPaper } from '../customers/id-number';
import { toEmailLocale, type EmailLocale } from '../email/verification-email';
import { daysOf, readRules } from '../prices/price-rules';
import { TEXT } from './contract-text';

/** One line of the contract. `secret` lines are hidden in part on the public page. */
export interface Row {
  label: string;
  value: string;
  secret?: boolean;
  strong?: boolean;
  /** What an empty line says on a screen and after the signature: "None", or a dash. */
  empty?: string;
}

/**
 * The contract as it was when the client signed. It is saved whole with the signature,
 * so a price or a name that changes later never changes a signed contract.
 */
export interface ContractData {
  v: 1;
  locale: EmailLocale;
  ref: string;
  madeOn: string;
  agency: { name: string; address: string | null; phone: string | null; ice: string | null; logoUrl: string | null };
  client: string;
  car: string;
  sections: { title: string; rows: Row[] }[];
  terms: string[];
}

export const CONTRACT_BOOKING = {
  car: true,
  customer: true,
  agency: true,
  extras: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.BookingInclude;
export type ContractBooking = Prisma.BookingGetPayload<{ include: typeof CONTRACT_BOOKING }>;

const TAG: Record<EmailLocale, string> = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' };
const BLANK = '____________________';
const DASH = '—';
/** What the agency wrote, or an empty line to fill in by hand on the paper. */
const written = (label: string, value?: string | null, secret = false): Row => (value?.trim() ? { label, value: value.trim(), secret } : { label, value: BLANK, empty: DASH });

export function buildContract(b: ContractBooking, now = new Date()): ContractData {
  const { agency, customer, car } = b;
  const locale = toEmailLocale(agency.emailLanguage);
  const t = TEXT[locale];
  const day = (d: Date) => new Intl.DateTimeFormat(TAG[locale], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
  const number = (n: number) => new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { maximumFractionDigits: 2 }).format(n);
  const money = (n: number) => `${number(n)} MAD`;
  const rules = readRules(agency.prices);
  const days = daysOf(b.startDate.toISOString().slice(0, 10), b.endDate.toISOString().slice(0, 10));
  const extras = b.extras.map((e) => ({ ...e, amount: Number(e.amount) }));
  const total = Number(b.totalPrice);
  const rental = extras.reduce((sum, e) => sum - e.amount, total);
  const own = (agency.contractTerms ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

  return {
    v: 1,
    locale,
    ref: b.id.slice(0, 8).toUpperCase(),
    madeOn: new Intl.DateTimeFormat(TAG[locale], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Casablanca' }).format(now),
    agency: { name: agency.name, address: agency.address, phone: agency.businessPhone, ice: agency.taxId, logoUrl: agency.logoUrl },
    client: `${customer.firstName} ${customer.lastName}`.replace(/ -$/, ''),
    car: `${car.brand} ${car.model}`,
    sections: [
      {
        title: t.client,
        rows: [
          { label: t.name, value: `${customer.firstName} ${customer.lastName}`.replace(/ -$/, ''), strong: true },
          { label: customer.identityType === 'PASSPORT' ? t.passport : t.id, value: idForPaper(customer.identityNumber), secret: hasIdNumber(customer.identityNumber) },
          { label: t.phone, value: customer.phone },
          written(t.address, customer.address),
          written(t.licence, customer.licenceNumber, true),
          ...(b.secondDriver || extras.some((e) => e.kind === 'SECOND_DRIVER') ? [written(t.second, b.secondDriver), written(t.secondLicence, b.secondLicence, true)] : []),
        ],
      },
      {
        title: t.car,
        rows: [
          { label: t.model, value: `${car.brand} ${car.model} (${car.year})`, strong: true },
          { label: t.plate, value: car.licensePlate },
          { label: t.km, value: `${number(b.kmOut ?? car.mileage)} km` },
          b.fuelOut == null ? { label: t.fuel, value: BLANK, empty: DASH } : { label: t.fuel, value: t.tank[Math.round(b.fuelOut / 2)] },
        ],
      },
      {
        title: t.rental,
        rows: [
          { label: t.from, value: [day(b.startDate), b.giveTime].filter(Boolean).join(', '), strong: true },
          // Written only when the car is not given at the agency.
          ...(b.givePlace ? [{ label: t.givenAt, value: b.givePlace }] : []),
          { label: t.to, value: [day(b.endDate), b.backTime].filter(Boolean).join(', '), strong: true },
          ...(b.backPlace ? [{ label: t.backAt, value: b.backPlace }] : []),
          { label: t.days, value: number(days) },
        ],
      },
      {
        title: t.price,
        rows: [
          { label: t.rentalPrice, value: money(rental) },
          ...extras.map((e) => ({ label: e.kind === 'OTHER' && e.label ? e.label : (t.extra[e.kind] ?? t.extra.OTHER), value: money(e.amount) })),
          { label: t.total, value: money(total), strong: true },
          Number(b.depositAmount) > 0 ? { label: t.deposit, value: `${money(Number(b.depositAmount))} (${t.method[b.depositMethod] ?? b.depositMethod})` } : { label: t.deposit, value: BLANK, empty: t.none },
          { label: t.kmLimit, value: rules.kmPerDay ? `${number(rules.kmPerDay)} km ${t.perDay}` : t.noLimit },
          ...(rules.kmPerDay && rules.kmPrice ? [{ label: t.moreKm, value: money(rules.kmPrice) }] : []),
        ],
      },
    ],
    terms: own.length ? own.slice(0, 40) : [...t.terms],
  };
}

/** The saved contract, or null when it is from an older version. */
export function readContract(content: string): ContractData | null {
  if (!content.startsWith('{')) return null;
  try {
    const data = JSON.parse(content) as ContractData;
    return data.v === 1 ? data : null;
  } catch {
    return null;
  }
}

/** The contract as it is signed: no empty line stays open. */
export const closeLines = (data: ContractData): ContractData => ({
  ...data,
  sections: data.sections.map((s) => ({ ...s, rows: s.rows.map(({ empty, ...r }) => (/^_+$/.test(r.value) ? { ...r, value: empty ?? DASH } : r)) })),
});

/** On the public page an ID number shows only its end: "••••812". */
export const hideSecrets = (data: ContractData): ContractData => ({
  ...data,
  sections: data.sections.map((s) => ({ ...s, rows: s.rows.map((r) => (r.secret ? { ...r, value: `••••${r.value.slice(-3)}` } : r)) })),
});
