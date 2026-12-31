import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type ClientBill } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { dayKey } from '../analytics/day';
import { EmailService } from '../email/email.service';
import { renderEmail } from '../email/layout';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { PdfEngineService } from '../pdf-engine/pdf-engine.service';
import { PrismaService } from '../prisma/prisma.service';
import { plainName } from '../reminders/reminder-emails';
import { isRealAddress } from '../reminders/reminders.service';
import { BILL_BOOKING, buildBill, clientName, linesOf, splitVat, totalOf, type BillData, type Buyer } from './bill-data';
import { billHtml } from './bill-html';

/** The link in the email or in WhatsApp opens the paper this long. */
export const LINK_DAYS = 90;
const MAIL = {
  fr: { subject: 'Votre facture {n} de {a}', title: 'Votre facture', line: 'Bonjour {c}, voici votre facture pour la location de la voiture {v}.', number: 'Numéro', total: 'Total', button: 'Ouvrir la facture', footer: 'Le lien marche 90 jours. Une question ? Répondez à l’agence : {p}' },
  en: { subject: 'Your invoice {n} from {a}', title: 'Your invoice', line: 'Hello {c}, here is your invoice for the rental of the {v}.', number: 'Number', total: 'Total', button: 'Open the invoice', footer: 'The link works for 90 days. A question? Ask the agency: {p}' },
  ar: { subject: 'فاتورتك {n} من {a}', title: 'فاتورتك', line: 'مرحبًا {c}، هذه فاتورتك عن كراء السيارة {v}.', number: 'الرقم', total: 'المجموع', button: 'فتح الفاتورة', footer: 'الرابط صالح 90 يومًا. سؤال؟ اتصل بالوكالة: {p}' },
};

/** The invoices an agency gives to its clients. */
@Injectable()
export class BillsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pdf: PdfEngineService,
    private readonly auditLogs: AuditLogsService,
    private readonly config: ConfigService,
    private readonly email: EmailService,
    @Optional() private readonly entitlements?: EntitlementsService,
  ) {}

  private link(token: string) {
    return `${(this.config.get<string>('PUBLIC_APP_URL') || 'http://localhost:3002').replace(/\/$/, '')}/api/public/bills/${token}`;
  }

  /** The invoice of a booking, and whether the price changed after it was made. */
  async ofBooking(agencyId: string, bookingId: string) {
    const booking = await this.booking(agencyId, bookingId);
    const bill = await this.current(this.prisma, agencyId, bookingId);
    const now = totalOf(linesOf(booking));
    const before = bill ?? (await this.prisma.clientBill.findFirst({ where: { agencyId, kind: 'INVOICE', booking: { customerId: booking.customerId } }, orderBy: { issuedAt: 'desc' } }));
    const known = before && (before.content as unknown as BillData).buyer;
    return {
      bill: bill && this.view(bill),
      total: now,
      changed: !!bill && Number(bill.total) !== now,
      // The company of this client was typed once; nobody types it again.
      buyer: known ? { name: known.name, address: known.address ?? '', ice: known.ice ?? '' } : { name: clientName(booking.customer), address: booking.customer.address ?? '', ice: '' },
      ready: !!booking.agency.taxId,
      cancelled: booking.status === 'CANCELLED',
    };
  }

  /** Makes the invoice. With `replace`, the old one gets a credit note first. */
  async make(agencyId: string, actorId: string, bookingId: string, buyer: Buyer, replace = false) {
    const booking = await this.booking(agencyId, bookingId);
    if (!buyer.name.trim()) throw new BadRequestException('Write the name of the client.');
    if (booking.status === 'CANCELLED') throw new ConflictException('This booking is cancelled.');
    if (totalOf(linesOf(booking)) <= 0) throw new ConflictException('There is nothing to pay for this booking.');
    const bill = await this.inLine(agencyId, async (tx, next) => {
      const old = await this.current(tx, agencyId, bookingId);
      if (old && !replace) throw new ConflictException({ code: 'BILL_EXISTS', message: 'This booking already has an invoice.' });
      if (old) await this.takeBack(tx, next, old, actorId);
      const data = buildBill(booking, buyer);
      return next({ kind: 'INVOICE', content: data as unknown as Prisma.InputJsonValue, total: totalOf(data.lines), bookingId, createdById: actorId });
    });
    await this.auditLogs.log(agencyId, actorId, 'MAKE_INVOICE', 'BOOKING', bookingId, null, { number: bill.number });
    return this.ofBooking(agencyId, bookingId);
  }

  /** An invoice is never deleted: a credit note takes it back, and both stay in the book. */
  async cancel(agencyId: string, actorId: string, id: string) {
    const bill = await this.find(agencyId, id);
    if (bill.kind !== 'INVOICE') throw new ConflictException('A credit note cannot be cancelled.');
    const credit = await this.inLine(agencyId, async (tx, next) => {
      if (await tx.clientBill.findUnique({ where: { creditOfId: id }, select: { id: true } })) throw new ConflictException('This invoice is already cancelled.');
      return this.takeBack(tx, next, bill, actorId);
    });
    await this.auditLogs.log(agencyId, actorId, 'CANCEL_INVOICE', 'BOOKING', bill.bookingId, null, { number: bill.number, credit: credit.number });
    return this.view(credit);
  }

  /** All papers of one month, newest first. */
  async month(agencyId: string, asked?: string) {
    const month = asked ?? dayKey(new Date()).slice(0, 7);
    const start = new Date(`${month}-01T00:00:00Z`);
    const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const [bills, first] = await Promise.all([
      this.prisma.clientBill.findMany({ where: { agencyId, issuedAt: { gte: new Date(start.getTime() - 86_400_000), lt: new Date(next.getTime() + 86_400_000) } }, include: { credit: { select: { number: true } } }, orderBy: [{ year: 'desc' }, { seq: 'desc' }] }),
      this.prisma.clientBill.findFirst({ where: { agencyId }, orderBy: { issuedAt: 'asc' }, select: { issuedAt: true } }),
    ]);
    const rows = bills.map((b) => ({ ...this.view(b), day: dayKey(b.issuedAt), takenBackBy: b.credit?.number ?? null })).filter((b) => b.day.startsWith(month));
    const sum = (pick: (r: (typeof rows)[number]) => number) => Math.round(rows.reduce((n, r) => n + pick(r) * (r.kind === 'CREDIT' ? -100 : 100), 0)) / 100;
    return { month, first: first ? dayKey(first.issuedAt).slice(0, 7) : month, rows, totals: { total: sum((r) => r.total), vat: sum((r) => r.vat), net: sum((r) => r.net) } };
  }

  async paper(agencyId: string, id: string) {
    const bill = await this.find(agencyId, id);
    return { name: bill.number, pdf: await this.print(bill) };
  }

  /** The client opens the link from WhatsApp or the email. */
  async paperByLink(token: string) {
    const bill = /^[\w-]{20,64}$/.test(token) ? await this.prisma.clientBill.findUnique({ where: { token } }) : null;
    if (!bill || bill.issuedAt.getTime() < Date.now() - LINK_DAYS * 86_400_000) throw new NotFoundException('This link does not work any more. Ask the agency for the invoice.');
    return { name: bill.number, pdf: await this.print(bill) };
  }

  async send(agencyId: string, id: string) {
    const bill = await this.prisma.clientBill.findFirst({ where: { id, agencyId }, include: { booking: { select: { customer: { select: { email: true, firstName: true } } } } } });
    if (!bill) throw new NotFoundException('Invoice not found');
    const to = bill.booking.customer.email;
    if (!isRealAddress(to)) throw new BadRequestException({ code: 'NO_EMAIL', message: 'This client has no email address.' });
    if (this.entitlements && !(await this.entitlements.take(agencyId, 'emails'))) throw new ConflictException({ code: 'NO_EMAILS_LEFT', message: 'The emails of this month are used up.' });
    const d = bill.content as unknown as BillData;
    const t = MAIL[d.locale];
    const fill = (s: string) => s.replace('{n}', bill.number).replace('{a}', plainName(d.seller.name)).replace('{c}', plainName(bill.booking.customer.firstName, 40)).replace('{v}', plainName(d.car)).replace('{p}', d.seller.phone ?? d.seller.email ?? plainName(d.seller.name));
    const sent = await this.email.send(to, renderEmail(d.locale, { subject: fill(t.subject), title: t.title, lines: [fill(t.line)], facts: [[t.number, bill.number], [t.total, `${Number(bill.total).toFixed(2)} MAD`]], button: t.button, link: this.link(bill.token), footer: fill(t.footer) }));
    if (sent?.success === false) throw new BadRequestException({ code: 'EMAIL_NOT_SENT', message: 'The email could not be sent. Try again in a few minutes.' });
    return { sent: true };
  }

  // ── Inside ────────────────────────────────────────────────────────────────

  private async booking(agencyId: string, id: string) {
    const booking = await this.prisma.booking.findFirst({ where: { id, agencyId }, include: BILL_BOOKING });
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }
  private async find(agencyId: string, id: string) {
    const bill = await this.prisma.clientBill.findFirst({ where: { id, agencyId } });
    if (!bill) throw new NotFoundException('Invoice not found');
    return bill;
  }
  /** The invoice that counts: not taken back by a credit note. */
  private current(db: Prisma.TransactionClient, agencyId: string, bookingId: string) {
    return db.clientBill.findFirst({ where: { agencyId, bookingId, kind: 'INVOICE', credit: null }, orderBy: { issuedAt: 'desc' } });
  }
  private takeBack(tx: Prisma.TransactionClient, next: Next, old: ClientBill, actorId: string) {
    const content = { ...(old.content as unknown as BillData), creditOf: { number: old.number, day: dayKey(old.issuedAt) } };
    return next({ kind: 'CREDIT', content: content as unknown as Prisma.InputJsonValue, total: old.total, bookingId: old.bookingId, createdById: actorId, creditOfId: old.id });
  }

  /** One after the other for each agency, so the numbers have no hole and never come twice. */
  private inLine<R>(agencyId: string, work: (tx: Prisma.TransactionClient, next: Next) => Promise<R>): Promise<R> {
    return this.prisma.$transaction(
      async (tx) => {
        const [agency] = await tx.$queryRaw<{ billStart: number }[]>`SELECT "billStart" FROM "Agency" WHERE "id" = ${agencyId} FOR UPDATE`;
        const year = Number(dayKey(new Date()).slice(0, 4));
        const next: Next = async (data) => {
          const last = await tx.clientBill.findFirst({ where: { agencyId, year }, orderBy: { seq: 'desc' }, select: { seq: true } });
          // The first number can be chosen once, by an agency that made invoices somewhere else before.
          const ever = last ? 1 : await tx.clientBill.count({ where: { agencyId } });
          const seq = last ? last.seq + 1 : ever ? 1 : Math.max(1, agency?.billStart ?? 1);
          return tx.clientBill.create({ data: { ...data, agencyId, year, seq, number: `${year}-${String(seq).padStart(4, '0')}`, token: randomBytes(24).toString('base64url') } });
        };
        return work(tx, next);
      },
      { timeout: 15_000 },
    );
  }

  private async print(bill: ClientBill) {
    const paid = bill.kind === 'CREDIT' ? null : await this.paidFor(bill.bookingId);
    return this.pdf.print(billHtml(bill.content as unknown as BillData, { number: bill.number, kind: bill.kind, issuedAt: bill.issuedAt, paid }));
  }
  private async paidFor(bookingId: string) {
    const payments = await this.prisma.payment.findMany({ where: { status: 'VERIFIED', invoice: { bookingId } }, select: { amount: true, type: true } });
    return payments.reduce((n, p) => (p.type === 'REFUND' ? n.minus(p.amount) : n.plus(p.amount)), new Prisma.Decimal(0)).toNumber();
  }

  private view(b: ClientBill) {
    const d = b.content as unknown as BillData;
    return { id: b.id, number: b.number, kind: b.kind, issuedAt: b.issuedAt, bookingId: b.bookingId, client: d.buyer.name, ice: d.buyer.ice ?? null, car: d.car, ...splitVat(d.lines, d.vatRate), link: this.link(b.token) };
  }
}

type Next = (data: Omit<Prisma.ClientBillUncheckedCreateInput, 'agencyId' | 'year' | 'seq' | 'number' | 'token'>) => Promise<ClientBill>;
