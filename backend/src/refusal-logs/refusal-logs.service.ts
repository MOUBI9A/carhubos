import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { categoryOf, type Category } from '../market/category';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRefusalLogDto } from './dto/refusal-logs.dto';

const FITS: Record<string, Category> = { ECONOMY: 'CITY', COMPACT: 'SEDAN', SUV: 'SUV', VAN: 'VAN', LUXURY: 'LUXURY' };
const day = (d: Date) => d.toISOString().slice(0, 10);
const todayInMorocco = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date());

type FleetCar = Prisma.CarGetPayload<{ select: typeof CAR }>;
const CAR = { id: true, brand: true, model: true, category: true, pricePerDay: true } satisfies Prisma.CarSelect;

/** Does this car fit what the client asked for? A booking that was refused wrote the brand, the form writes a kind. */
export function fits(car: Pick<FleetCar, 'brand' | 'model' | 'category'>, wanted: string): boolean {
  if (wanted === 'ANY') return true;
  return FITS[wanted] ? categoryOf(car) === FITS[wanted] : car.brand.toLowerCase() === wanted.toLowerCase();
}

/** The waiting list: clients who wanted a car when none was free, and the cars that became free for them. */
@Injectable()
export class RefusalLogsService {
  constructor(private prisma: PrismaService) {}

  async create(agencyId: string, dto: CreateRefusalLogDto) {
    const [start, end] = [new Date(dto.requestedStartDate), new Date(dto.requestedEndDate)];
    if (day(end) <= day(start)) throw new BadRequestException('The last day must be after the first day.');
    return this.prisma.refusalLog.create({
      data: {
        ...dto,
        potentialRevenue: dto.potentialRevenue ?? (await this.worth(agencyId, dto.requestedCarType, start, end)),
        requestedStartDate: start,
        requestedEndDate: end,
        agencyId,
      },
    });
  }

  /**
   * Newest first. For everyone who still waits, `freeCars` says how many cars that fit are free
   * on all the wanted days; it is null when the days are over.
   */
  async findAll(agencyId: string) {
    const logs = await this.prisma.refusalLog.findMany({
      where: { agencyId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const free = await this.freeFor(agencyId, logs);
    return logs.map((log) => ({ ...log, freeCars: free.get(log.id) ?? null }));
  }

  /** How many waiting clients can have a car now. The morning alert says it. */
  async canBeCalled(agencyId: string): Promise<number> {
    const logs = await this.prisma.refusalLog.findMany({
      where: { agencyId, status: 'WAITING', requestedEndDate: { gte: new Date() } },
      take: 200,
    });
    return [...(await this.freeFor(agencyId, logs)).values()].filter((n) => n > 0).length;
  }

  private async freeFor(agencyId: string, logs: { id: string; status: string; requestedCarType: string; requestedStartDate: Date; requestedEndDate: Date }[]) {
    const today = todayInMorocco();
    const waiting = logs
      .filter((l) => l.status === 'WAITING' && day(l.requestedEndDate) > today)
      // The rental can still begin today when the first day is already gone.
      .map((l) => ({ id: l.id, wanted: l.requestedCarType, start: day(l.requestedStartDate) < today ? today : day(l.requestedStartDate), end: day(l.requestedEndDate) }));
    const free = new Map<string, number>();
    if (!waiting.length) return free;

    const [cars, bookings] = await Promise.all([
      this.bookableCars(agencyId),
      this.prisma.booking.findMany({
        where: { agencyId, status: { in: ['REQUESTED', 'APPROVED', 'ACTIVE', 'OVERDUE'] } },
        select: { carId: true, status: true, startDate: true, endDate: true },
      }),
    ]);
    const taken = new Map<string, { start: string; end: string; late: boolean }[]>();
    for (const b of bookings) taken.set(b.carId, [...(taken.get(b.carId) ?? []), { start: day(b.startDate), end: day(b.endDate), late: b.status === 'OVERDUE' }]);
    for (const w of waiting) {
      // Per day, like every booking: a car that comes back on the 26th can leave again on the 26th.
      const isFree = (carId: string) => !taken.get(carId)?.some((b) => b.start < w.end && (b.end > w.start || (b.late && w.start <= today)));
      free.set(w.id, cars.filter((c) => fits(c, w.wanted) && isFree(c.id)).length);
    }
    return free;
  }

  /** Cars that can be rented at all: in service, with papers that are valid. */
  private bookableCars(agencyId: string): Promise<FleetCar[]> {
    return this.prisma.car.findMany({
      where: {
        agencyId,
        status: { not: 'OUT_OF_SERVICE' },
        documents: { none: { isMandatory: true, OR: [{ status: 'EXPIRED' }, { expiryDate: { lt: new Date() } }] } },
      },
      select: CAR,
    });
  }

  /** What this rental could bring: the cheapest car that fits, for all the days. */
  private async worth(agencyId: string, wanted: string, start: Date, end: Date): Promise<Prisma.Decimal> {
    const days = Math.max(1, Math.round((Date.parse(day(end)) - Date.parse(day(start))) / 86_400_000));
    const prices = (await this.bookableCars(agencyId)).filter((c) => fits(c, wanted)).map((c) => c.pricePerDay);
    return prices.length ? Prisma.Decimal.min(...prices).times(days).toDecimalPlaces(2) : new Prisma.Decimal(0);
  }

  async markAsRecovered(agencyId: string, id: string) {
    return this.updateStatus(agencyId, id, 'RECOVERED');
  }

  /** Update a refusal log status (RECOVERED | LOST) with agency ownership guard. */
  async updateStatus(agencyId: string, id: string, status: string) {
    const log = await this.prisma.refusalLog.findFirst({
      where: { id, agencyId },
    });
    if (!log) {
      throw new NotFoundException('Refusal log not found');
    }
    return this.prisma.refusalLog.update({
      where: { id },
      data: { status },
    });
  }
}
