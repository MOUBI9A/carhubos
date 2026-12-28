import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AnalyticsService } from '../analytics/analytics.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ContractsService } from '../contracts/contracts.service';
import { daysOf, extraPrice, quote, type ExtraKind } from '../prices/price-rules';
import { lessOff } from '../care/rules';
import { PricesService } from '../prices/prices.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { WebhooksService } from '../webhooks/webhooks.service';
import type { ChangeBookingDto } from './dto/change.dto';
import { NO_VAT } from './extras.service';
import { sameDaysWhere } from './overlap';

const day = (d: Date) => d.toISOString().slice(0, 10);
const at = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00.000Z`);
const todayInMorocco = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date());
const zero = new Prisma.Decimal(0);

const WITH_MONEY = {
  car: true,
  extras: { orderBy: { createdAt: 'asc' } },
  invoices: { where: { status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'asc' }, include: { payments: { where: { status: { in: ['VERIFIED', 'PENDING'] } } } } },
} satisfies Prisma.BookingInclude;
type FullBooking = Prisma.BookingGetPayload<{ include: typeof WITH_MONEY }>;
type Bill = FullBooking['invoices'][number];

const paid = (bill: Bill, only?: 'VERIFIED') => bill.payments.filter((p) => !only || p.status === only).reduce((n, p) => (p.type === 'REFUND' ? n.minus(p.amount) : n.plus(p.amount)), zero);

/**
 * The client calls: "two days more", "one day later", "a bigger car". Before the car leaves,
 * everything can change. While the client has the car, only the last day and the price can.
 * The bill follows; money that the client already gave always stays on it.
 */
@Injectable()
export class ChangesService {
  private readonly logger = new Logger(ChangesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogs: AuditLogsService,
    private readonly prices: PricesService,
    private readonly contracts: ContractsService,
    private readonly webhooks: WebhooksService,
    private readonly analytics: AnalyticsService,
    @Optional() private readonly push?: PushService,
  ) {}

  /** What the change would cost, before anybody says yes. Nothing is saved. */
  async look(agencyId: string, bookingId: string, want: ChangeBookingDto) {
    const { booking, ...plan } = await this.plan(this.prisma, agencyId, bookingId, want);
    // `paid` above `rental`: the client gets the difference back, or the price stays higher.
    return { free: await this.isFree(this.prisma, booking.id, plan.carId, plan.start, plan.end), days: plan.days, before: booking.totalPrice, rental: plan.rental, normal: plan.normal, total: plan.total, paid: plan.paidRental };
  }

  async change(agencyId: string, bookingId: string, want: ChangeBookingDto, actorId: string) {
    const { before, after, signAgain } = await this.prisma.$transaction(async (tx) => {
      // One change at a time, and no payment or other booking in the middle of it.
      await tx.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} AND "agencyId" = ${agencyId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "bookingId" = ${bookingId} ORDER BY "id" FOR UPDATE`;
      const { booking, ...plan } = await this.plan(tx, agencyId, bookingId, want);
      await tx.$queryRaw`SELECT "id" FROM "Car" WHERE "id" = ${plan.carId} FOR UPDATE`;
      if (!(await this.isFree(tx, booking.id, plan.carId, plan.start, plan.end))) {
        throw new ConflictException({ statusCode: 409, code: 'CAR_TAKEN', message: 'Another client has this car on these days.' });
      }

      if (plan.rental.lt(plan.paidRental)) {
        if (!want.giveBack) throw new ConflictException({ statusCode: 409, code: 'ALREADY_PAID', paid: Number(plan.paidRental), message: `The client already paid ${plan.paidRental.toFixed(2)} MAD. The price cannot be lower.` });
        await this.giveBack(tx, booking, plan.paidRental.minus(plan.rental), want.giveBack, actorId);
      }
      await this.setRental(tx, booking, plan.rental);
      for (const { extra, amount } of plan.lines) {
        const bill = booking.invoices.find((i) => i.id === extra.invoiceId);
        if (!bill || extra.amount.eq(amount)) continue;
        await this.setBill(tx, bill, amount, !NO_VAT.includes(extra.kind as ExtraKind));
        await tx.bookingExtra.update({ where: { id: extra.id }, data: { amount } });
      }

      const sameDays = day(booking.startDate) === plan.start && day(booking.endDate) === plan.end;
      if (day(booking.endDate) !== plan.end) {
        // The client asked for more days and the agency changed the last day: that is the answer.
        const asked = await tx.extensionRequest.findFirst({ where: { bookingId, status: 'PENDING' }, select: { id: true, newEndDate: true } });
        if (asked) await tx.extensionRequest.update({ where: { id: asked.id }, data: { status: day(asked.newEndDate) <= plan.end ? 'ACCEPTED' : 'REFUSED', decidedAt: new Date() } });
      }
      const after = await tx.booking.update({
        where: { id: bookingId },
        data: {
          carId: plan.carId,
          totalPrice: plan.total,
          ...(sameDays ? {} : { startDate: day(booking.startDate) === plan.start ? booking.startDate : at(plan.start), endDate: at(plan.end) }),
          ...(booking.status === 'OVERDUE' && plan.end >= todayInMorocco() ? { status: 'ACTIVE' } : {}),
        },
        include: { car: true },
      });
      return { before: booking, after, signAgain: plan.out ? false : await this.contracts.isSigned(tx, bookingId) };
    });

    const what = (b: { startDate: Date; endDate: Date; totalPrice: Prisma.Decimal; car: { brand: string; model: string; licensePlate: string } }) => ({ from: day(b.startDate), to: day(b.endDate), car: `${b.car.brand} ${b.car.model} (${b.car.licensePlate})`, price: Number(b.totalPrice) });
    await this.auditLogs.log(agencyId, actorId, 'CHANGE_BOOKING', 'BOOKING', bookingId, what(before), what(after));
    // The paper follows: what the client signed before is kept, and the new text waits for a new signature.
    await this.contracts.renew(agencyId, bookingId, signAgain).catch((err: Error) => this.logger.error(`Contract of ${bookingId} not renewed: ${err.message}`));
    // What a car earns moves with the booking, and with money that goes back.
    for (const carId of new Set([before.carId, after.carId])) await this.analytics.calculateCarRoi(agencyId, carId);
    await this.webhooks.trigger(agencyId, 'BOOKING_STATUS_UPDATED', after);
    if (after.renterId) await this.tellTheClient(after.renterId, after);
    return { signAgain };
  }

  // ── How ───────────────────────────────────────────────────────────────────

  private async plan(db: Prisma.TransactionClient, agencyId: string, bookingId: string, want: ChangeBookingDto) {
    const booking = await db.booking.findFirst({ where: { id: bookingId, agencyId }, include: WITH_MONEY });
    if (!booking) throw new NotFoundException('Booking not found');
    const out = ['ACTIVE', 'OVERDUE'].includes(booking.status);
    if (!out && !['REQUESTED', 'APPROVED'].includes(booking.status)) throw new ConflictException('This rental is finished. It cannot be changed any more.');

    const old = { start: day(booking.startDate), end: day(booking.endDate) };
    const start = want.startDate?.slice(0, 10) ?? old.start;
    const end = want.endDate?.slice(0, 10) ?? old.end;
    const carId = want.carId ?? booking.carId;
    if (out && (start !== old.start || carId !== booking.carId)) throw new BadRequestException('The car already left. Only the last day and the price can change.');
    if (end <= start) throw new BadRequestException('End date must be after start date');
    if (daysOf(start, end) > 366) throw new BadRequestException('A rental can be one year long, not more.');
    if (end !== old.end && end < todayInMorocco()) throw new BadRequestException('The last day cannot be in the past.');

    let car = booking.car;
    if (carId !== booking.carId) {
      const other = await db.car.findFirst({ where: { id: carId, agencyId }, include: { documents: true } });
      if (!other || other.status === 'OUT_OF_SERVICE') throw new NotFoundException('Car not found');
      const late = other.documents.find((d) => d.isMandatory && (d.status === 'EXPIRED' || d.expiryDate < new Date()));
      if (late) throw new ForbiddenException(`Vehicle Hard-Locked: ${late.type} is expired.`);
      car = other;
    }

    const rules = await this.prices.rules(agencyId);
    const price = (c: { pricePerDay: Prisma.Decimal }, to: string) => new Prisma.Decimal(lessOff(quote(Number(c.pricePerDay), start, to, rules).total, booking.offPercent));
    const extrasNow = booking.extras.reduce((n, e) => n.plus(e.amount), zero);
    const rentalNow = booking.totalPrice.minus(extrasNow);
    const oldDays = daysOf(old.start, old.end);
    const days = daysOf(start, end);

    let normal = rentalNow;
    if (out) {
      // The days that are added cost what they cost; coming back earlier gives nothing back by itself.
      if (end > old.end) normal = rentalNow.plus(Prisma.Decimal.max(0, price(car, end).minus(price(car, old.end))));
    } else if (start !== old.start || end !== old.end || carId !== booking.carId) {
      normal = price(car, end);
    }
    normal = normal.toDecimalPlaces(2);
    const rental = want.price === undefined ? normal : new Prisma.Decimal(want.price).toDecimalPlaces(2);

    // A child seat is paid per day: it follows the number of days, as long as nobody wrote another amount.
    const lines = booking.extras.map((extra) => {
      const rule = rules.extras[extra.kind as ExtraKind];
      const perDay = rule?.per === 'DAY' && extra.amount.eq(extraPrice(rule, oldDays));
      const bill = booking.invoices.find((i) => i.id === extra.invoiceId);
      const amount = perDay && days !== oldDays && (days > oldDays || !out) ? new Prisma.Decimal(extraPrice(rule, days)) : extra.amount;
      return { extra, amount: bill && amount.lt(paid(bill)) ? extra.amount : amount };
    });

    const own = booking.invoices.filter((i) => !i.label);
    const paidRental = own.reduce((n, i) => n.plus(paid(i)), zero);
    return { booking, out, start, end, carId, days, normal, rental, lines, total: rental.plus(lines.reduce((n, l) => n.plus(l.amount), zero)), paidRental };
  }

  private async isFree(db: Prisma.TransactionClient, bookingId: string, carId: string, start: string, end: string) {
    const other = await db.booking.findFirst({
      where: { carId, id: { not: bookingId }, status: { in: ['REQUESTED', 'APPROVED', 'ACTIVE', 'OVERDUE'] }, ...sameDaysWhere(at(start), at(end)) },
      select: { id: true },
    });
    return !other;
  }

  /** Only money that is really there can go back, the newest bill first. */
  private async giveBack(tx: Prisma.TransactionClient, booking: FullBooking, amount: Prisma.Decimal, method: string, actorId: string) {
    let rest = amount;
    for (const bill of booking.invoices.filter((i) => !i.label).reverse()) {
      const part = Prisma.Decimal.min(rest, paid(bill, 'VERIFIED'));
      if (part.lte(0)) continue;
      bill.payments.push(await tx.payment.create({ data: { invoiceId: bill.id, amount: part, type: 'REFUND', method, status: 'VERIFIED', verifiedById: actorId } }));
      rest = rest.minus(part);
    }
    if (rest.gt(0)) throw new ConflictException({ statusCode: 409, code: 'CHECK_FIRST', message: 'First confirm the money that the agent received.' });
  }

  /** The rental can have more than one bill (more days were added). The newest changes first. */
  private async setRental(tx: Prisma.TransactionClient, booking: FullBooking, rental: Prisma.Decimal) {
    const own = booking.invoices.filter((i) => !i.label);
    let rest = rental.minus(own.reduce((n, i) => n.plus(i.amount), zero));
    if (rest.isZero()) return;
    if (!own.length) {
      await tx.invoice.create({ data: { agencyId: booking.agencyId, bookingId: booking.id, amount: rental, taxAmount: rental.times(20).dividedBy(120).toDecimalPlaces(2), status: 'DUE' } });
      return;
    }
    for (const bill of [...own].reverse()) {
      const amount = Prisma.Decimal.max(paid(bill), bill.amount.plus(rest));
      rest = rest.minus(amount.minus(bill.amount));
      await this.setBill(tx, bill, amount, true);
      if (rest.isZero()) return;
    }
  }

  private async setBill(tx: Prisma.TransactionClient, bill: Bill, amount: Prisma.Decimal, vat: boolean) {
    const got = paid(bill, 'VERIFIED');
    await tx.invoice.update({
      where: { id: bill.id },
      data: { amount, taxAmount: vat ? amount.times(20).dividedBy(120).toDecimalPlaces(2) : 0, status: got.gte(amount) ? 'PAID' : got.gt(0) ? 'PARTIAL' : 'DUE' },
    });
  }

  /** Bell of a client with an account. The change stands even if the bell fails. */
  private async tellTheClient(renterId: string, b: { id: string; startDate: Date; endDate: Date; car: { brand: string; model: string } }) {
    try {
      await tell(this.prisma, this.push, [renterId], {
        type: 'BOOKING_CHANGED',
        title: 'The agency changed your booking',
        body: `${b.car.brand} ${b.car.model}, ${day(b.startDate)} → ${day(b.endDate)}`,
        relatedType: 'Booking',
        relatedId: b.id,
      });
    } catch (err) {
      this.logger.error(`Could not announce the change of ${b.id}: ${(err as Error).message}`);
    }
  }
}
