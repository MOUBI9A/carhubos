import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface MaySee {
  cars: boolean;
  customers: boolean;
  bookings: boolean;
}

const TAKE = 8;
const MAX_WORDS = 5;

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  /**
   * "dacia logan", "logan 2024", "alami meryem", "06 12 34": every word must be found somewhere, in
   * any order. All reads stay inside one agency, where the lists are short enough to look inside words.
   */
  async search(agencyId: string, query: string, may: MaySee) {
    const words = query.trim().split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
    // A phone number is often typed with spaces, or with 0 in place of +212.
    const digits = /^[+\d\s().-]{4,}$/.test(query.trim()) ? query.replace(/\D/g, '').replace(/^(?:00)?212|^0/, '') : '';
    if (!words.length) return { cars: [], customers: [], bookings: [], total: 0 };

    const has = (w: string) => ({ contains: w, mode: 'insensitive' as const });
    const car = (w: string): Prisma.CarWhereInput[] => [{ brand: has(w) }, { model: has(w) }, { licensePlate: has(w) }, ...(/^(19|20)\d\d$/.test(w) ? [{ year: Number(w) }] : [])];
    const person = (w: string): Prisma.CustomerWhereInput[] => [{ firstName: has(w) }, { lastName: has(w) }, { phone: { contains: w } }, { email: has(w) }, { identityNumber: has(w) }];
    const byPhone: Prisma.CustomerWhereInput[] = digits.length >= 4 ? [{ phone: { contains: digits } }] : [];

    const [cars, customers, bookings] = await Promise.all([
      may.cars
        ? this.prisma.car.findMany({
            where: { agencyId, AND: words.map((w) => ({ OR: car(w) })) },
            select: { id: true, brand: true, model: true, licensePlate: true, status: true, pricePerDay: true },
            take: TAKE,
            orderBy: { createdAt: 'desc' },
          })
        : [],
      may.customers
        ? this.prisma.customer.findMany({
            where: { agencyId, OR: [{ AND: words.map((w) => ({ OR: person(w) })) }, ...byPhone] },
            select: { id: true, firstName: true, lastName: true, phone: true, identityNumber: true, status: true },
            take: TAKE,
            orderBy: { createdAt: 'desc' },
          })
        : [],
      may.bookings
        ? this.prisma.booking.findMany({
            where: {
              agencyId,
              OR: [
                ...(words.length === 1 ? [{ id: { startsWith: words[0].toLowerCase() } }] : []),
                {
                  AND: words.map((w) => ({
                    OR: [{ status: { startsWith: w, mode: 'insensitive' as const } }, ...car(w).map((c) => ({ car: c })), ...(may.customers ? person(w).map((p) => ({ customer: p })) : [])],
                  })),
                },
                ...(may.customers ? byPhone.map((p) => ({ customer: p })) : []),
              ],
            },
            select: {
              id: true,
              status: true,
              startDate: true,
              endDate: true,
              totalPrice: true,
              car: { select: { id: true, brand: true, model: true, licensePlate: true } },
              customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
            },
            take: TAKE,
            orderBy: { startDate: 'desc' },
          })
        : [],
    ]);

    return { cars, customers, bookings, total: cars.length + customers.length + bookings.length };
  }
}
