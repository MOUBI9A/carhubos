import { ConflictException, Injectable, Optional, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { PrismaService } from '../prisma/prisma.service';

// discoverAssets scans every OTHER agency's active listings — unlike most
// list endpoints in this app, its result set grows with the whole platform,
// not one tenant. Capped (matches the /public/fleet precedent), not
// paginated, so the existing flat-array response + marketplace grid are
// unchanged.
const HUB_DISCOVER_CAP = 100;

@Injectable()
export class HubService {
  constructor(
    private prisma: PrismaService,
    @Optional() private entitlements?: EntitlementsService,
  ) {}

  /**
   * Agencies list their idle cars for the network
   */
  async listAsset(agencyId: string, carId: string, b2bRate: number) {
    await this.entitlements?.assertFeature(agencyId, 'hub');
    const car = await this.prisma.car.findFirst({
      where: { id: carId, agencyId },
      select: { id: true },
    });
    if (!car) throw new NotFoundException('Car not found');

    const existing = await this.prisma.hubListing.findUnique({
      where: { carId },
      select: { id: true },
    });
    if (existing) throw new ConflictException('Car is already listed on the hub');

    return this.prisma.hubListing.create({
      data: {
        agencyId,
        carId,
        dailyRateB2B: new Prisma.Decimal(b2bRate.toString()),
        status: 'ACTIVE',
      },
    });
  }

  /** The caller's own active offers, whatever the car is doing today. */
  async myListings(agencyId: string) {
    return this.prisma.hubListing.findMany({
      where: { agencyId, status: 'ACTIVE' },
      include: { car: true, agency: { select: { name: true, city: true, businessPhone: true } } },
      orderBy: { createdAt: 'desc' },
      take: HUB_DISCOVER_CAP,
    });
  }

  /**
   * Search for cars available from other agencies
   */
  async discoverAssets(myAgencyId: string) {
    const me = await this.prisma.agency.findUnique({ where: { id: myAgencyId }, select: { isDemo: true } });
    return this.prisma.hubListing.findMany({
      where: {
        agencyId: { not: myAgencyId },
        status: 'ACTIVE',
        car: { status: 'AVAILABLE' },
        // Anybody can open the demo: an example agency never sees the phone of a real one.
        ...(me?.isDemo ? { agency: { isDemo: true } } : {}),
      },
      include: {
        // Enough to choose a car. The plate, the kilometers and what it earns stay with its agency.
        car: { select: { id: true, brand: true, model: true, year: true, imageUrl: true, category: true, seats: true, fuelType: true, gearbox: true } },
        agency: {
          select: { name: true, city: true, businessPhone: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: HUB_DISCOVER_CAP,
    });
  }
}
