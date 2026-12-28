import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { carsLike, carWord, peopleLike, personWord, phoneDigits, wordsOf } from './words';

export interface MaySee {
  cars: boolean;
  customers: boolean;
  bookings: boolean;
}

const TAKE = 8;

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  /**
   * How a text is understood: ./words.ts. All reads stay inside one agency, where the lists are
   * short enough to look inside words.
   */
  async search(agencyId: string, query: string, may: MaySee) {
    const words = wordsOf(query);
    if (!words.length) return { cars: [], customers: [], bookings: [], total: 0 };

    const [cars, customers, bookings] = await Promise.all([
      may.cars
        ? this.prisma.car.findMany({
            where: { agencyId, ...carsLike(query) },
            select: { id: true, brand: true, model: true, licensePlate: true, status: true, pricePerDay: true },
            take: TAKE,
            orderBy: { createdAt: 'desc' },
          })
        : [],
      may.customers
        ? this.prisma.customer.findMany({
            where: { agencyId, ...peopleLike(query) },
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
                    OR: [{ status: { startsWith: w, mode: 'insensitive' as const } }, ...carWord(w).map((c) => ({ car: c })), ...(may.customers ? personWord(w).map((p) => ({ customer: p })) : [])],
                  })),
                },
                ...(may.customers && phoneDigits(query) ? [{ customer: { phone: { contains: phoneDigits(query) } } }] : []),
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
