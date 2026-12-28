import type { Prisma } from '@prisma/client';
import { TEXT } from '../contracts/contract-text';
import { toEmailLocale, type EmailLocale } from '../email/verification-email';
import { NO_VAT } from '../bookings/extras.service';
import { daysOf, type ExtraKind } from '../prices/price-rules';

export interface BillLine {
  text: string;
  amount: number;
  /** A traffic fine or a repaired damage gives money back: no VAT on it. */
  vat: boolean;
}
export interface Buyer {
  name: string;
  address?: string | null;
  ice?: string | null;
  phone?: string | null;
}
/** An invoice as it was on the day it was made. Later changes of names or prices do not touch it. */
export interface BillData {
  v: 1;
  locale: EmailLocale;
  seller: { name: string; address: string | null; phone: string | null; email: string | null; ice: string | null; line: string | null; logoUrl: string | null };
  buyer: Buyer;
  car: string;
  plate: string;
  from: string;
  to: string;
  days: number;
  lines: BillLine[];
  vatRate: number;
  /** On a credit note: the number and the day of the invoice it takes back. */
  creditOf?: { number: string; day: string };
}

export const BILL_BOOKING = {
  car: true,
  customer: true,
  agency: true,
  extras: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.BookingInclude;
type BillBooking = Prisma.BookingGetPayload<{ include: typeof BILL_BOOKING }>;

const RENTAL: Record<EmailLocale, string> = { fr: 'Location de voiture', en: 'Car rental', ar: 'كراء سيارة' };
const cents = (n: number) => Math.round(n * 100) / 100;
export const clientName = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.replace(/ -$/, '').trim();
export const totalOf = (lines: BillLine[]) => cents(lines.reduce((n, l) => n + l.amount, 0));

/** The VAT is inside every price (founder decision); this takes it out again for the paper. */
export function splitVat(lines: BillLine[], rate: number) {
  const total = totalOf(lines);
  const taxed = lines.filter((l) => l.vat).reduce((n, l) => n + l.amount, 0);
  const vat = rate > 0 ? cents(taxed - taxed / (1 + rate / 100)) : 0;
  return { total, vat, net: cents(total - vat) };
}

export function linesOf(b: BillBooking): BillLine[] {
  const t = TEXT[toEmailLocale(b.agency.emailLanguage)];
  const extras = b.extras.map((e) => ({ text: (e.kind === 'OTHER' && e.label) || (t.extra[e.kind] ?? t.extra.OTHER), amount: Number(e.amount), vat: !NO_VAT.includes(e.kind as ExtraKind) }));
  const rental = cents(Number(b.totalPrice) - extras.reduce((n, e) => n + e.amount, 0));
  return [{ text: RENTAL[toEmailLocale(b.agency.emailLanguage)], amount: rental, vat: true }, ...extras];
}

export function buildBill(b: BillBooking, buyer: Buyer): BillData {
  const from = b.startDate.toISOString().slice(0, 10);
  const to = b.endDate.toISOString().slice(0, 10);
  const { agency } = b;
  return {
    v: 1,
    locale: toEmailLocale(agency.emailLanguage),
    seller: { name: agency.name, address: agency.address, phone: agency.businessPhone, email: agency.contactEmail, ice: agency.taxId, line: agency.billLine, logoUrl: agency.logoUrl },
    buyer: { name: buyer.name.trim(), address: buyer.address?.trim() || null, ice: buyer.ice?.trim() || null, phone: b.customer.phone },
    car: `${b.car.brand} ${b.car.model}`,
    plate: b.car.licensePlate,
    from,
    to,
    days: daysOf(from, to),
    lines: linesOf(b),
    vatRate: agency.vatRate,
  };
}
