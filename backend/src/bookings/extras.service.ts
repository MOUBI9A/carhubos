import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ExtraKind } from '../prices/price-rules';
import { PrismaService } from '../prisma/prisma.service';

/** A fine or a repaired damage gives money back; it is not a service, so no VAT is counted in it. */
export const NO_VAT: ExtraKind[] = ['FINE', 'DAMAGE'];

/** What a client owes for something that happened. A chosen extra, like a child seat, is another thing. */
const OWED: ExtraKind[] = ['LATE', 'KM', 'DAMAGE', 'FINE'];

export interface BillLine {
  agencyId: string;
  bookingId: string;
  kind: ExtraKind;
  label?: string | null;
  amount: Prisma.Decimal | number;
  actorId?: string;
}

/** Adds one line to the bill of a rental: its own invoice, open until the client pays. */
export async function addToBill(tx: Prisma.TransactionClient, line: BillLine) {
  const amount = new Prisma.Decimal(line.amount).toDecimalPlaces(2);
  const { agencyId, bookingId, kind } = line;
  const label = line.label?.trim().slice(0, 120) || null;
  const invoice = await tx.invoice.create({
    data: {
      agencyId,
      bookingId,
      amount,
      taxAmount: NO_VAT.includes(kind) ? 0 : amount.times(20).dividedBy(120).toDecimalPlaces(2),
      status: 'DUE',
      label: kind,
    },
  });
  const extra = await tx.bookingExtra.create({
    data: { agencyId, bookingId, invoiceId: invoice.id, kind, label, amount, createdById: line.actorId ?? null },
  });
  await tx.booking.update({ where: { id: bookingId }, data: { totalPrice: { increment: amount } } });
  return extra;
}

/** Extra costs of a rental: child seat, fuel, cleaning, damage… */
@Injectable()
export class ExtrasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async add(agencyId: string, bookingId: string, dto: { kind: ExtraKind; label?: string; amount: number }, actorId: string) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, agencyId }, select: { id: true, status: true } });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.status === 'CANCELLED') throw new ConflictException('This booking is cancelled.');
    const extra = await this.prisma.$transaction((tx) => addToBill(tx, { agencyId, bookingId, actorId, ...dto }));
    await this.auditLogs.log(agencyId, actorId, 'ADD_EXTRA', 'BOOKING', bookingId, null, { kind: extra.kind, label: extra.label, amount: extra.amount });
    return this.bill(agencyId, bookingId);
  }

  /** Only while the client has not paid it. The cancelled invoice stays in the books. */
  async remove(agencyId: string, bookingId: string, extraId: string, actorId: string, mayForgive = true) {
    const extra = await this.prisma.bookingExtra.findFirst({
      where: { id: extraId, bookingId, agencyId },
      include: { invoice: { include: { payments: { where: { status: { in: ['VERIFIED', 'PENDING'] } }, select: { id: true }, take: 1 } } } },
    });
    if (!extra) throw new NotFoundException('This line is not on the bill any more.');
    if (!mayForgive && OWED.includes(extra.kind as ExtraKind)) throw new ForbiddenException('Only the owner or a manager can take this line off the bill.');
    if (extra.invoice.payments.length) throw new ConflictException('The client already paid this line.');
    await this.prisma.$transaction(async (tx) => {
      // Deleted first: two people pressing together cannot take the amount away twice.
      const { count } = await tx.bookingExtra.deleteMany({ where: { id: extraId } });
      if (!count) return;
      await tx.invoice.update({ where: { id: extra.invoiceId }, data: { status: 'CANCELLED' } });
      await tx.booking.update({ where: { id: bookingId }, data: { totalPrice: { decrement: extra.amount } } });
      await tx.trafficFine.updateMany({ where: { agencyId, bookingId, status: 'CHARGED', extraId: null }, data: { status: 'NEW' } });
    });
    await this.auditLogs.log(agencyId, actorId, 'REMOVE_EXTRA', 'BOOKING', bookingId, { kind: extra.kind, label: extra.label, amount: extra.amount }, null);
    return this.bill(agencyId, bookingId);
  }

  private async bill(agencyId: string, bookingId: string) {
    return this.prisma.booking.findFirst({
      where: { id: bookingId, agencyId },
      select: { id: true, totalPrice: true, extras: { orderBy: { createdAt: 'asc' } } },
    });
  }
}
