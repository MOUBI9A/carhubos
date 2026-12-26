import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { addToBill } from '../bookings/extras.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateFineDto, UpdateFineDto } from './fines.dto';
import { fromMorocco, moroccoDay } from './morocco-time';

const DAY_MS = 86_400_000;
const DRIVER = {
  id: true,
  startDate: true,
  endDate: true,
  leftAt: true,
  backAt: true,
  status: true,
  customer: { select: { id: true, firstName: true, lastName: true, phone: true, identityType: true, identityNumber: true } },
} satisfies Prisma.BookingSelect;
type Driver = Prisma.BookingGetPayload<{ select: typeof DRIVER }>;

/** Did this rental have the car at that moment? The real hours win; without them, the days of the booking. */
export function hadTheCar(b: Pick<Driver, 'startDate' | 'endDate' | 'leftAt' | 'backAt' | 'status'>, at: Date): boolean {
  const day = moroccoDay(at);
  const out = b.status === 'ACTIVE' || b.status === 'OVERDUE';
  // The paper of the police has no seconds.
  const left = b.leftAt && Math.floor(b.leftAt.getTime() / 60_000) * 60_000;
  const after = left ? at.getTime() >= left : day >= b.startDate.toISOString().slice(0, 10);
  const before = b.backAt ? at <= b.backAt : out || day <= b.endDate.toISOString().slice(0, 10);
  return after && before;
}

/** Traffic fines: find who had the car, put the fine on the bill of that client. */
@Injectable()
export class FinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async list(agencyId: string) {
    return this.prisma.trafficFine.findMany({
      where: { agencyId },
      include: {
        car: { select: { id: true, brand: true, model: true, licensePlate: true, imageUrl: true } },
        booking: { select: DRIVER },
        extra: { select: { id: true, invoice: { select: { status: true } } } },
      },
      orderBy: { happenedAt: 'desc' },
      take: 500,
    });
  }

  async who(agencyId: string, carId: string, local: string): Promise<Driver[]> {
    const at = fromMorocco(local);
    if (Number.isNaN(at.getTime())) throw new BadRequestException('Write the day and the hour of the fine.');
    return this.whoAt(agencyId, carId, at);
  }

  /** The same question for an exact moment. Accidents ask it too. */
  async whoAt(agencyId: string, carId: string, at: Date): Promise<Driver[]> {
    const near = await this.prisma.booking.findMany({
      where: {
        agencyId,
        carId,
        status: { in: ['ACTIVE', 'OVERDUE', 'COMPLETED'] },
        startDate: { lte: new Date(at.getTime() + 2 * DAY_MS) },
        OR: [{ endDate: { gte: new Date(at.getTime() - 2 * DAY_MS) } }, { backAt: { gte: at } }, { status: { in: ['ACTIVE', 'OVERDUE'] } }],
      },
      select: DRIVER,
      orderBy: { startDate: 'desc' },
      take: 20,
    });
    return near.filter((b) => hadTheCar(b, at));
  }

  async create(agencyId: string, dto: CreateFineDto, actorId: string) {
    const car = await this.prisma.car.findFirst({ where: { id: dto.carId, agencyId }, select: { id: true } });
    if (!car) throw new NotFoundException('Car not found');
    const at = fromMorocco(dto.at);
    if (at.getTime() > Date.now() + DAY_MS) throw new BadRequestException('This day is in the future.');
    const drivers = await this.who(agencyId, dto.carId, dto.at);
    const bookingId = dto.bookingId ?? (drivers.length === 1 ? drivers[0].id : null);
    if (bookingId) await this.assertOurs(agencyId, bookingId, dto.carId);
    const fine = await this.prisma.trafficFine.create({
      data: {
        agencyId,
        carId: dto.carId,
        bookingId,
        happenedAt: at,
        kind: dto.kind,
        amount: dto.amount,
        place: dto.place?.trim() || null,
        number: dto.number?.trim() || null,
        createdById: actorId,
      },
    });
    await this.auditLogs.log(agencyId, actorId, 'ADD_FINE', 'CAR', dto.carId, null, { fineId: fine.id, amount: dto.amount, bookingId });
    return fine;
  }

  /** The client pays it: one more line on the bill of the rental. */
  async charge(agencyId: string, id: string, actorId: string) {
    const fine = await this.ours(agencyId, id);
    if (!fine.bookingId) throw new BadRequestException('Nobody had the car at this moment.');
    const { bookingId } = fine;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.trafficFine.updateMany({ where: { id, agencyId, status: 'NEW' }, data: { status: 'CHARGED' } });
      if (!count) throw new ConflictException('This fine is already on a bill.');
      const label = [moroccoDay(fine.happenedAt), fine.place].filter(Boolean).join(', ');
      const extra = await addToBill(tx, { agencyId, bookingId, kind: 'FINE', label, amount: fine.amount, actorId });
      await tx.trafficFine.update({ where: { id }, data: { extraId: extra.id } });
    });
    await this.auditLogs.log(agencyId, actorId, 'CHARGE_FINE', 'BOOKING', bookingId, null, { fineId: id, amount: fine.amount });
    return this.list(agencyId);
  }

  async update(agencyId: string, id: string, dto: UpdateFineDto) {
    const fine = await this.ours(agencyId, id);
    if (fine.status === 'CHARGED' && (dto.bookingId !== undefined || dto.status === 'NEW')) {
      throw new ConflictException('This fine is on the bill of a client. Take it off the bill first.');
    }
    if (dto.bookingId) await this.assertOurs(agencyId, dto.bookingId, fine.carId);
    await this.prisma.trafficFine.update({ where: { id }, data: { status: dto.status, bookingId: dto.bookingId } });
    return this.list(agencyId);
  }

  async remove(agencyId: string, id: string, actorId: string) {
    const fine = await this.ours(agencyId, id);
    if (fine.status === 'CHARGED') throw new ConflictException('This fine is on the bill of a client. Take it off the bill first.');
    await this.prisma.trafficFine.delete({ where: { id } });
    await this.auditLogs.log(agencyId, actorId, 'REMOVE_FINE', 'CAR', fine.carId, { fineId: id, amount: fine.amount }, null);
    return this.list(agencyId);
  }

  private async ours(agencyId: string, id: string) {
    const fine = await this.prisma.trafficFine.findFirst({ where: { id, agencyId } });
    if (!fine) throw new NotFoundException('Fine not found');
    return fine;
  }

  private async assertOurs(agencyId: string, bookingId: string, carId: string) {
    const known = await this.prisma.booking.count({ where: { id: bookingId, agencyId, carId } });
    if (!known) throw new NotFoundException('Booking not found');
  }
}
