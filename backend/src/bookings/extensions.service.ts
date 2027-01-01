import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { quote } from '../prices/price-rules';
import { lessOff } from '../care/rules';
import { PricesService } from '../prices/prices.service';
import { sameDaysWhere } from './overlap';

const DAY_MS = 86_400_000;
const MAX_EXTRA_DAYS = 30;
const dayStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * "Can I keep the car two more days?" The client asks from their own space, the
 * agency says yes or no. Dates, price and invoice change only after a yes.
 */
@Injectable()
export class ExtensionsService {
  private readonly logger = new Logger(ExtensionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogs: AuditLogsService,
    private readonly prices: PricesService,
    @Optional() private readonly push?: PushService,
  ) {}

  /** The client asks. Only for a car they have now, and only if it is free after. */
  async ask(renterId: string, bookingId: string, newEnd: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, renterId },
      include: { car: true, customer: true },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    if (!['ACTIVE', 'OVERDUE'].includes(booking.status)) {
      throw new BadRequestException('Only a car you have now can be kept longer.');
    }
    const to = dayStart(new Date(newEnd));
    const days = Math.round((to.getTime() - dayStart(booking.endDate).getTime()) / DAY_MS);
    if (to < dayStart(new Date())) throw new BadRequestException('The new last day is already over. Choose a later day.');
    if (!(days >= 1) || days > MAX_EXTRA_DAYS) {
      throw new BadRequestException(`You can ask for 1 to ${MAX_EXTRA_DAYS} more days.`);
    }
    if (await this.prisma.extensionRequest.findFirst({ where: { bookingId, status: 'PENDING' }, select: { id: true } })) {
      throw new ConflictException({
        statusCode: 409,
        code: 'EXTENSION_PENDING',
        message: 'You already asked. The agency will answer soon.',
      });
    }
    await this.assertCarFree(this.prisma, booking, to);

    // The long price minus the old one, so ten days cost the same asked at once or in two times.
    const rules = await this.prices.rules(booking.agencyId);
    const until = (end: Date) => lessOff(quote(Number(booking.car.pricePerDay), day(booking.startDate), day(end), rules).total, booking.offPercent);

    const request = await this.prisma.extensionRequest.create({
      data: {
        bookingId,
        agencyId: booking.agencyId,
        oldEndDate: booking.endDate,
        newEndDate: to,
        extraPrice: new Prisma.Decimal(Math.max(0, until(to) - until(booking.endDate))).toDecimalPlaces(2),
      },
    });
    await this.tell(
      { agencyId: booking.agencyId, role: { in: ['OWNER', 'MANAGER', 'AGENT'] } },
      'EXTENSION_REQUEST',
      'A client asks for more days',
      `${booking.customer.firstName} ${booking.customer.lastName}, ${booking.car.brand} ${booking.car.model}, ${day(booking.endDate)} → ${day(to)}`,
      booking.id,
    );
    return request;
  }

  /** The agency answers. A yes moves the last day and adds the extra days to the bill. */
  async answer(agencyId: string, bookingId: string, accept: boolean, actorId: string) {
    const request = await this.prisma.extensionRequest.findFirst({
      where: { bookingId, agencyId, status: 'PENDING' },
      include: { booking: { include: { car: true } } },
    });
    if (!request) throw new NotFoundException('No open request for this booking');
    const { booking } = request;

    const updated = await this.prisma.$transaction(async (tx) => {
      // Claimed inside the transaction: two people answering at once cannot bill twice.
      const claimed = await tx.extensionRequest.updateMany({
        where: { id: request.id, status: 'PENDING' },
        data: { status: accept ? 'ACCEPTED' : 'REFUSED', decidedAt: new Date() },
      });
      if (!claimed.count) throw new ConflictException('This request already has an answer.');
      if (!accept) return booking;
      if (!['ACTIVE', 'OVERDUE'].includes(booking.status)) {
        throw new ConflictException('This rental is already finished.');
      }

      await tx.$queryRaw`SELECT "id" FROM "Car" WHERE "id" = ${booking.carId} FOR UPDATE`;
      await this.assertCarFree(tx, booking, request.newEndDate);

      await tx.invoice.create({
        data: {
          amount: request.extraPrice,
          // VAT is included in the price, as for the first invoice.
          taxAmount: request.extraPrice.times(20).dividedBy(120).toDecimalPlaces(2),
          agencyId,
          bookingId,
          status: 'DUE',
        },
      });
      return tx.booking.update({
        where: { id: bookingId },
        data: {
          endDate: request.newEndDate,
          totalPrice: booking.totalPrice.plus(request.extraPrice),
          ...(booking.status === 'OVERDUE' && request.newEndDate >= dayStart(new Date()) ? { status: 'ACTIVE' } : {}),
        },
      });
    });

    await this.auditLogs.log(
      agencyId,
      actorId,
      accept ? 'EXTEND_BOOKING' : 'REFUSE_EXTENSION',
      'BOOKING',
      bookingId,
      { endDate: request.oldEndDate },
      { endDate: updated.endDate },
    );
    if (booking.renterId) {
      await this.tell(
        { id: booking.renterId },
        accept ? 'EXTENSION_ACCEPTED' : 'EXTENSION_REFUSED',
        accept ? 'You can keep the car longer' : 'The agency cannot give you more days',
        `${booking.car.brand} ${booking.car.model}, ${day(accept ? request.newEndDate : request.oldEndDate)}`,
        bookingId,
      );
    }
    return { accepted: accept, endDate: updated.endDate, totalPrice: updated.totalPrice, status: updated.status };
  }

  private async assertCarFree(
    db: Pick<Prisma.TransactionClient, 'booking'>,
    booking: { id: string; carId: string; startDate: Date },
    newEnd: Date,
  ) {
    const next = await db.booking.findFirst({
      where: {
        carId: booking.carId,
        id: { not: booking.id },
        status: { in: ['REQUESTED', 'APPROVED', 'ACTIVE', 'OVERDUE'] },
        ...sameDaysWhere(booking.startDate, newEnd),
      },
      select: { id: true },
    });
    if (next) {
      throw new ConflictException({
        statusCode: 409,
        code: 'CAR_TAKEN_AFTER',
        message: 'Another client has this car on these days.',
      });
    }
  }

  /** Bell message. The request stands even if the bell fails. */
  private async tell(who: Prisma.UserWhereInput, type: string, title: string, body: string, bookingId: string) {
    try {
      const people = await this.prisma.user.findMany({ where: who, select: { id: true } });
      await tell(this.prisma, this.push, people.map((p) => p.id), { type, title, body, relatedType: 'Booking', relatedId: bookingId });
    } catch (err) {
      this.logger.error(`Could not announce ${type} for ${bookingId}: ${(err as Error).message}`);
    }
  }
}
