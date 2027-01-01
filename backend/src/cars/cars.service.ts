import { carsLike } from '../common/search/words';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCarDto, ListCarsQueryDto, UpdateCarDto } from './dto/cars.dto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { PublicPhotosService } from '../media/public-photos.service';

const MAX_PHOTOS = 8;

const withoutMoney = <T extends { currentRoi: number }>({ currentRoi: _roi, ...car }: T) => car;

@Injectable()
export class CarsService {
  constructor(
    private prisma: PrismaService,
    private auditLogs: AuditLogsService,
    private entitlements: EntitlementsService,
    // Optional so the unit specs can build the service by hand; Nest always gives it.
    @Optional() private photos?: PublicPhotosService,
  ) {}

  async create(agencyId: string, createCarDto: CreateCarDto, actorId: string) {
    // SaaS gates: block suspended tenants, then enforce the plan's fleet limit
    // (no-op on unlimited/BETA plans). PLAN_LIMIT_REACHED drives the upgrade prompt.
    await this.entitlements.assertOperating(agencyId);
    await this.entitlements.assertWithinLimit(agencyId, 'cars');

    // licensePlate is unique per agency — surface a clean 409 instead of a P2002 500
    const existing = await this.prisma.car.findFirst({
      where: { agencyId, licensePlate: createCarDto.licensePlate },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        'A vehicle with this license plate already exists in your fleet',
      );
    }

    const car = await this.prisma.car.create({
      data: {
        ...createCarDto,
        agencyId,
      },
    });

    await this.auditLogs.log(
      agencyId,
      actorId,
      'CREATE_CAR',
      'CAR',
      car.id,
      null,
      car,
    );

    return car;
  }

  /** Cars from an Excel file. A plate that is already here is not added again; the limit of the plan still counts. */
  async importMany(agencyId: string, rows: CreateCarDto[], actorId: string) {
    let added = 0;
    let known = 0;
    for (const row of rows) {
      try {
        await this.create(agencyId, row, actorId);
        added++;
      } catch (err) {
        if (!(err instanceof ConflictException)) {
          // For example the limit of the plan: what is already added stays, and the reason is told.
          if (!added) throw err;
          return { added, known, stopped: (err as Error).message };
        }
        known++;
      }
    }
    return { added, known };
  }

  /**
   * Fleet list — cars with their compliance documents so the UI can
   * derive real compliance scores, plus booking counts for context.
   *
   * Backward compatible: with no page/limit it returns the bare array
   * exactly as before. When page or limit is provided it returns a
   * paginated envelope { items, total, page, limit }.
   */
  async findAll(agencyId: string, query: ListCarsQueryDto = {}, money = true) {
    const { page, limit, search } = query;

    const where: Prisma.CarWhereInput = { agencyId, ...(search?.trim() ? carsLike(search) : {}) };

    const listArgs = {
      where,
      include: {
        documents: {
          select: {
            id: true,
            type: true,
            status: true,
            expiryDate: true,
            isMandatory: true,
          },
          orderBy: { expiryDate: 'asc' },
        },
        _count: { select: { bookings: true } },
      },
      orderBy: { createdAt: 'desc' },
    } satisfies Prisma.CarFindManyArgs;

    // Legacy shape — bare array — when pagination isn't requested. Capped
    // (P2 backlog: this was the one unbounded default path), not paginated,
    // so existing flat-array consumers are unchanged; callers who need the
    // whole fleet can still opt into the paginated envelope below.
    if (page === undefined && limit === undefined) {
      const all = await this.prisma.car.findMany({ ...listArgs, take: 2000 });
      return money ? all : all.map(withoutMoney);
    }

    const currentPage = page ?? 1;
    const pageSize = limit ?? 20;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.car.findMany({
        ...listArgs,
        skip: (currentPage - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.car.count({ where }),
    ]);

    return { items: money ? items : items.map(withoutMoney), total, page: currentPage, limit: pageSize };
  }

  /** Lean lookup used internally (audit before/after states, ownership checks). */
  async findOne(agencyId: string, id: string) {
    const car = await this.prisma.car.findFirst({
      where: { id, agencyId },
    });
    if (!car) {
      throw new NotFoundException('Car not found');
    }
    return car;
  }

  /**
   * Car profile — full detail for the fleet detail page: documents,
   * maintenance history, recent bookings and verified financials.
   */
  async findOneDetailed(agencyId: string, id: string, money = true) {
    const car = await this.prisma.car.findFirst({
      where: { id, agencyId },
      include: {
        documents: { orderBy: { expiryDate: 'asc' } },
        maintenance: { orderBy: { createdAt: 'desc' } },
        bookings: {
          take: 8,
          orderBy: { createdAt: 'desc' },
          include: {
            customer: { select: { firstName: true, lastName: true } },
          },
        },
        hubListing: { select: { id: true, dailyRateB2B: true, status: true } },
      },
    });
    if (!car) {
      throw new NotFoundException('Car not found');
    }

    // What the car earns is for the people who see the money of the agency.
    if (!money) return { ...withoutMoney(car), maintenance: car.maintenance.map(({ cost: _cost, ...m }) => m), hubListing: car.hubListing && { id: car.hubListing.id, status: car.hubListing.status } };

    // Verified cash flow for this asset (strict ERP: real payments only)
    const revenueAgg = await this.prisma.payment.aggregate({
      _sum: { amount: true },
      where: {
        type: 'INCOME',
        status: 'VERIFIED',
        invoice: { booking: { carId: id } },
      },
    });
    // Money is Prisma.Decimal — sum and subtract in Decimal space, exact.
    // The global DecimalToNumberInterceptor serialises these to JSON numbers.
    const totalRevenue = revenueAgg._sum.amount ?? new Prisma.Decimal(0);
    const totalMaintenanceCost = car.maintenance.reduce(
      (sum, m) => sum.plus(m.cost),
      new Prisma.Decimal(0),
    );

    return {
      ...car,
      financials: {
        totalRevenue,
        totalMaintenanceCost,
        netProfit: totalRevenue.minus(totalMaintenanceCost),
      },
    };
  }

  async update(
    agencyId: string,
    id: string,
    updateCarDto: UpdateCarDto,
    actorId: string,
  ) {
    const oldCar = await this.findOne(agencyId, id);
    const link = updateCarDto.imageUrl;
    const updatedCar = await this.prisma.car.update({
      where: { id },
      data:
        link && link !== oldCar.imageUrl
          ? { ...updateCarDto, photos: [link, ...this.photosOf(oldCar).slice(1)] }
          : updateCarDto,
    });

    // oldCar.pricePerDay is a Prisma.Decimal — compare via .equals(), not !==,
    // (a number vs Decimal !== is always true and mislabels every edit).
    const action =
      updateCarDto.pricePerDay !== undefined &&
      !oldCar.pricePerDay.equals(updateCarDto.pricePerDay)
        ? 'CHANGE_PRICE'
        : 'UPDATE_CAR';

    await this.auditLogs.log(
      agencyId,
      actorId,
      action,
      'CAR',
      id,
      oldCar,
      updatedCar,
    );

    return updatedCar;
  }

  /** A photo written by hand as a link counts as a photo too. */
  private photosOf(car: { photos: string[]; imageUrl: string | null }) {
    return car.photos.length ? car.photos : car.imageUrl ? [car.imageUrl] : [];
  }

  private savePhotos(id: string, photos: string[]) {
    return this.prisma.car.update({
      where: { id },
      data: { photos, imageUrl: photos[0] ?? null },
      select: { id: true, photos: true, imageUrl: true },
    });
  }

  async addPhoto(agencyId: string, id: string, file: { buffer: Buffer } | undefined) {
    const before = this.photosOf(await this.findOne(agencyId, id));
    if (before.length >= MAX_PHOTOS) throw new BadRequestException(`A car can have ${MAX_PHOTOS} photos.`);
    const url = await this.photos!.save(agencyId, 'cars', file);
    // Read again: two photos can arrive at the same moment.
    const now = this.photosOf(await this.findOne(agencyId, id));
    return this.savePhotos(id, [...now, url]);
  }

  async setMainPhoto(agencyId: string, id: string, url: string) {
    const photos = this.photosOf(await this.findOne(agencyId, id));
    if (!photos.includes(url)) throw new NotFoundException('Photo not found');
    return this.savePhotos(id, [url, ...photos.filter((p) => p !== url)]);
  }

  async removePhoto(agencyId: string, id: string, url: string) {
    const photos = this.photosOf(await this.findOne(agencyId, id));
    if (!photos.includes(url)) throw new NotFoundException('Photo not found');
    const saved = await this.savePhotos(id, photos.filter((p) => p !== url));
    await this.photos?.remove(agencyId, url);
    return saved;
  }

  async remove(agencyId: string, id: string, actorId: string) {
    const car = await this.findOne(agencyId, id);
    try {
      await this.prisma.car.delete({
        where: { id },
      });
    } catch (err) {
      // Booking FK is onDelete: Restrict — protect financial history
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2003'
      ) {
        throw new ConflictException(
          'This vehicle has booking history and cannot be deleted. Set it to OUT_OF_SERVICE instead.',
        );
      }
      throw err;
    }

    await this.auditLogs.log(
      agencyId,
      actorId,
      'DELETE_CAR',
      'CAR',
      id,
      car,
      null,
    );
  }
}
