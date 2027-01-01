import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { PrismaService } from '../prisma/prisma.service';
import { BookingsService } from '../bookings/bookings.service';
import { RequestsService } from '../market/requests.service';
import { RequestBookingDto } from './dto/request-booking.dto';

const DAY_MS = 86_400_000;
/** The same as the search of cars. */
const MAX_DAYS = 90;
const MAX_OPEN_REQUESTS = 3;

/**
 * Lets a renter ask for a car online. The request goes through the same
 * BookingsService.create() as a booking made at the counter (papers check,
 * blacklist check, overlap check, invoice), so there is one set of rules.
 * It is created as REQUESTED: the agency still has to approve it.
 */
@Injectable()
export class PortalBookingsService {
  private readonly logger = new Logger(PortalBookingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly requests: RequestsService,
    @Optional() private readonly push?: PushService,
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
      select: { id: true, agencyId: true, brand: true, model: true, agency: { select: { siteOn: true } } },
    });
    if (!car) throw new NotFoundException('Car not found');

    const [open, asked] = await Promise.all([
      this.prisma.booking.count({ where: { renterId: userId, status: 'REQUESTED', endDate: { gte: new Date() } } }),
      this.prisma.webRequest.count({ where: { userId, status: 'NEW', endDate: { gte: new Date() } } }),
    ]);
    if (open + asked >= MAX_OPEN_REQUESTS) {
      throw new ConflictException({
        statusCode: 409,
        code: 'TOO_MANY_REQUESTS_OPEN',
        message: 'You already have several requests waiting for an answer.',
      });
    }

    // Only a client this agency has already registered (with an ID check at the
    // counter) can book online; the portal never invents an identity number.
    const customer = await this.prisma.customer.findFirst({
      where: { agencyId: car.agencyId, userId },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!customer) return this.firstRental(userId, dto, car.agency?.siteOn !== false);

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

    const saved = await this.prisma.booking.update({
      where: { id: booking.id },
      data: { renterId: userId },
      select: { id: true, status: true, startDate: true, endDate: true, totalPrice: true },
    });
    await this.tellTheTeam(car.agencyId, customer, car, saved);
    return saved;
  }

  /** Only while the agency has not said yes. After that, a call is better than a button. */
  async cancel(userId: string, id: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id, renterId: userId },
      select: { id: true, status: true, agencyId: true, startDate: true, endDate: true, customer: { select: { firstName: true, lastName: true } }, car: { select: { brand: true, model: true } } },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.status !== 'REQUESTED') throw new ConflictException('The agency already answered. Please call them.');
    await this.bookings.updateStatus(booking.agencyId, id, 'CANCELLED', userId);
    await this.tellTheTeam(booking.agencyId, booking.customer, booking.car, booking, true);
    return { ok: true };
  }

  /**
   * The agency does not know this person yet, so it gets a request like from its website:
   * it calls, says yes, and the rental appears in the account.
   */
  private async firstRental(userId: string, dto: RequestBookingDto, takesRequests: boolean) {
    const [user, profile, last] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true, isVerified: true } }),
      this.prisma.clientProfile.findUnique({ where: { userId }, select: { phone: true } }),
      this.prisma.customer.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { phone: true } }),
    ]);
    const phone = dto.phone ?? profile?.phone;
    if (!takesRequests || !user || !phone) {
      throw new ConflictException({
        statusCode: 409,
        code: takesRequests ? 'FIRST_RENTAL_PHONE' : 'FIRST_RENTAL_IN_PERSON',
        message: 'For your first rental with this agency, please contact them directly.',
        phone: last?.phone ?? '',
      });
    }
    await this.requests.ask(
      { carId: dto.carId, from: dto.startDate.slice(0, 10), to: dto.endDate.slice(0, 10), name: user.name, phone, email: user.isVerified ? user.email : undefined, locale: dto.locale, source: 'MARKET' },
      userId,
    );
    return { asked: true, phone };
  }

  /** Puts "new request" in the bell of everyone who can answer it. The request stands even if this fails. */
  private async tellTheTeam(
    agencyId: string,
    customer: { firstName: string; lastName: string },
    car: { brand: string; model: string },
    booking: { id: string; startDate: Date; endDate: Date },
    cancelled = false,
  ) {
    try {
      const team = await this.prisma.user.findMany({
        where: { agencyId, role: { in: ['OWNER', 'MANAGER', 'AGENT'] } },
        select: { id: true },
      });
      const day = (d: Date) => d.toISOString().slice(0, 10);
      await tell(this.prisma, this.push, team.map((m) => m.id), {
        type: cancelled ? 'REQUEST_WITHDRAWN' : 'BOOKING_REQUEST',
        title: cancelled ? 'A client cancelled a request' : 'New booking request',
        body: `${customer.firstName} ${customer.lastName}, ${car.brand} ${car.model}, ${day(booking.startDate)} → ${day(booking.endDate)}`,
        relatedType: 'Booking',
        relatedId: booking.id,
      });
    } catch (err) {
      this.logger.error(`Could not announce request ${booking.id}: ${(err as Error).message}`);
    }
  }
}
