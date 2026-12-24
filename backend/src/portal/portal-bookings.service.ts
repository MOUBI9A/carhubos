import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BookingsService } from '../bookings/bookings.service';
import { RequestBookingDto } from './dto/request-booking.dto';

const DAY_MS = 86_400_000;
const MAX_DAYS = 60;
const MAX_OPEN_REQUESTS = 3;

/**
 * Lets a renter ask for a car online. The request goes through the same
 * BookingsService.create() as a booking made at the counter (papers check,
 * blacklist check, overlap check, invoice), so there is one set of rules.
 * It is created as REQUESTED: the agency still has to approve it.
 */
@Injectable()
export class PortalBookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
  ) {}

  async request(userId: string, dto: RequestBookingDto) {
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    const days = Math.ceil((end.getTime() - start.getTime()) / DAY_MS);
    if (start.getTime() < Date.now() - DAY_MS) {
      throw new BadRequestException('The first day is already over.');
    }
    if (days < 1 || days > MAX_DAYS) {
      throw new BadRequestException(`A rental lasts 1 to ${MAX_DAYS} days.`);
    }

    const car = await this.prisma.car.findFirst({
      where: { id: dto.carId, status: { not: 'OUT_OF_SERVICE' }, agency: { status: 'ACTIVE' } },
      select: { id: true, agencyId: true },
    });
    if (!car) throw new NotFoundException('Car not found');

    // Only a client this agency has already registered (with an ID check at the
    // counter) can book online; the portal never invents an identity number.
    const customer = await this.prisma.customer.findFirst({
      where: { agencyId: car.agencyId, userId },
      select: { id: true },
    });
    if (!customer) {
      throw new ConflictException({
        statusCode: 409,
        code: 'FIRST_RENTAL_IN_PERSON',
        message: 'For your first rental with this agency, please contact them directly.',
      });
    }

    const open = await this.prisma.booking.count({
      where: { renterId: userId, status: 'REQUESTED' },
    });
    if (open >= MAX_OPEN_REQUESTS) {
      throw new ConflictException({
        statusCode: 409,
        code: 'TOO_MANY_REQUESTS_OPEN',
        message: 'You already have several requests waiting for an answer.',
      });
    }

    let booking: { id: string };
    try {
      booking = await this.bookings.create(
        car.agencyId,
        {
          carId: car.id,
          customerId: customer.id,
          startDate: start.toISOString(),
          endDate: end.toISOString(),
        },
        userId,
      );
    } catch (err) {
      // The counter message can name another agency or a car's paper problem.
      // That is for staff, never for the renter.
      if (err instanceof ForbiddenException) {
        throw new ForbiddenException('This car cannot be booked online. Please contact the agency.');
      }
      throw err;
    }

    return this.prisma.booking.update({
      where: { id: booking.id },
      data: { renterId: userId },
      select: { id: true, status: true, startDate: true, endDate: true, totalPrice: true },
    });
  }
}
