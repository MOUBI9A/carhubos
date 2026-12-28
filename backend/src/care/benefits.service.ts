import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { dayKey } from '../analytics/day';
import { PrismaService } from '../prisma/prisma.service';
import { levelOf, readCare } from './rules';

export interface Benefit {
  /** What the next rental costs less, in %. 0 = the normal price. */
  percent: number;
  why: string | null;
  giftId: string | null;
  rentals: number;
  level: number;
  levelOff: number;
  next: { rentals: number; off: number } | null;
  gift: { percent: number; until: Date; why: string } | null;
}
export const NO_BENEFIT: Benefit = { percent: 0, why: null, giftId: null, rentals: 0, level: 0, levelOff: 0, next: null, gift: null };

/** A gift is free again when the rental that used it was cancelled. */
const UNUSED = { OR: [{ bookingId: null }, { booking: { status: 'CANCELLED' } }] } satisfies Prisma.ClientGiftWhereInput;

/** What a client pays less: the loyalty level or a gift, the better one. Never both together. */
@Injectable()
export class BenefitsService {
  constructor(private readonly prisma: PrismaService) {}

  async of(agencyId: string, customerId: string): Promise<Benefit> {
    const customer = await this.prisma.customer.findFirst({ where: { id: customerId, agencyId }, select: { status: true, agency: { select: { care: true } }, _count: { select: { oldRentals: true, bookings: { where: { status: 'COMPLETED' } } } } } });
    if (!customer || customer.status === 'BLACKLISTED') return NO_BENEFIT;
    const rentals = customer._count.bookings + customer._count.oldRentals;
    const { level, off, next } = levelOf(rentals, readCare(customer.agency.care));
    const gift = await this.prisma.clientGift.findFirst({
      where: { customerId, agencyId, until: { gte: new Date(dayKey(new Date())) }, ...UNUSED },
      orderBy: [{ percent: 'desc' }, { until: 'asc' }],
      select: { id: true, percent: true, until: true, why: true },
    });
    // The same percent: keep the gift for a next time.
    const byGift = !!gift && gift.percent > off;
    return {
      percent: byGift ? gift.percent : off,
      why: byGift ? gift.why : off ? 'LEVEL' : null,
      giftId: byGift ? gift.id : null,
      rentals, level, levelOff: off, next,
      gift: gift && { percent: gift.percent, until: gift.until, why: gift.why },
    };
  }

  /** Written together with the booking, so one gift never pays two rentals. */
  async use(db: Prisma.TransactionClient, giftId: string, bookingId: string): Promise<boolean> {
    const { count } = await db.clientGift.updateMany({ where: { id: giftId, ...UNUSED }, data: { bookingId } });
    return count === 1;
  }
}
