import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** The secret of the calendar link is given only by its own page (calendar/calendar.controller.ts). */
function withoutSecrets<T extends { calendarToken?: string | null }>(agency: T): Omit<T, 'calendarToken'> {
  const { calendarToken: _secret, ...rest } = agency;
  return rest;
}

@Injectable()
export class AgenciesService {
  constructor(private prisma: PrismaService) {}

  async getMyAgency(agencyId: string) {
    const agency = await this.prisma.agency.findFirst({
      // A soft-deleted agency is treated as gone — never resolve it.
      where: { id: agencyId, deletedAt: null },
      include: {
        users: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!agency) throw new NotFoundException('Agency not found');
    return withoutSecrets(agency);
  }

  async updateMyAgency(agencyId: string, data: {
    name?: string;
    contactEmail?: string;
    businessPhone?: string;
    address?: string;
    website?: string;
    emailLanguage?: string;
    insuranceUrl?: string;
    remindClients?: boolean;
    taxId?: string;
    contractTerms?: string;
    vatRate?: number;
    billLine?: string;
    billStart?: number;
  }) {
    return withoutSecrets(await this.prisma.agency.update({
      where: { id: agencyId },
      data,
    }));
  }

  /**
   * The guide of the first week: what a new agency has done already. Nothing is ticked by hand:
   * each line is read from what exists, so the guide is always true.
   */
  async firstSteps(agencyId: string) {
    const [agency, cars, withPhoto, clients, bookings, team] = await Promise.all([
      this.prisma.agency.findFirst({
        where: { id: agencyId, deletedAt: null },
        select: { createdAt: true, guideClosedAt: true, isDemo: true, logoUrl: true, coverUrl: true },
      }),
      this.prisma.car.count({ where: { agencyId } }),
      this.prisma.car.count({ where: { agencyId, imageUrl: { not: null } } }),
      this.prisma.customer.count({ where: { agencyId } }),
      this.prisma.booking.count({ where: { agencyId } }),
      this.prisma.user.count({ where: { agencyId, role: { in: ['OWNER', 'MANAGER', 'AGENT'] } } }),
    ]);
    if (!agency) throw new NotFoundException('Agency not found');
    return {
      since: agency.createdAt,
      // An example agency is full already: it has no first week.
      closed: !!agency.guideClosedAt || agency.isDemo,
      done: {
        car: cars > 0,
        photo: withPhoto > 0,
        client: clients > 0,
        booking: bookings > 0,
        site: !!(agency.logoUrl || agency.coverUrl),
        team: team > 1,
      },
    };
  }

  async closeGuide(agencyId: string) {
    await this.prisma.agency.update({ where: { id: agencyId }, data: { guideClosedAt: new Date() } });
    return { closed: true };
  }

  /**
   * Soft-delete an agency: stamp deletedAt instead of removing the row. This
   * preserves the cross-tenant trust graph (its authored reviews/flags survive,
   * anonymized via SetNull) and stops all of its users from operating, since
   * login and getMyAgency both filter deletedAt: null. NEVER hard-delete.
   *
   * `subdomain` and `contactEmail` are plain Postgres `@unique` indexes NOT
   * scoped to `deletedAt IS NULL` (Prisma's DSL can't express a partial unique
   * index without a raw migration). A tombstoned row therefore keeps occupying
   * both unique slots forever, so re-provisioning the same subdomain/email —
   * e.g. the same business re-signs after offboarding — would fail with a
   * permanent 409 and no code path to reclaim the value (finding #8). We rename
   * both fields off the tombstone here: the row keeps its historical identity as
   * a readable prefix, and we append `deleted-<id>` (the row's own uuid, so the
   * retired value is globally unique and can never re-collide) to free the slot.
   * The deletedAt guard above means this runs at most once per row (no
   * double-suffixing on a second call).
   */
  async softDelete(agencyId: string) {
    const agency = await this.prisma.agency.findFirst({
      where: { id: agencyId, deletedAt: null },
    });
    if (!agency) throw new NotFoundException('Agency not found');
    const tombstone = `deleted-${agency.id}`;
    return this.prisma.agency.update({
      where: { id: agencyId },
      data: {
        deletedAt: new Date(),
        contactEmail: `${agency.contactEmail}.${tombstone}`,
        // subdomain is nullable; a null already occupies no unique slot, so only
        // a set value needs to be moved aside.
        subdomain: agency.subdomain
          ? `${agency.subdomain}.${tombstone}`
          : agency.subdomain,
      },
    });
  }

  async getStats(agencyId: string) {
    const [totalCars, totalCustomers, totalBookings, activeBookings] = await Promise.all([
      this.prisma.car.count({ where: { agencyId } }),
      this.prisma.customer.count({ where: { agencyId } }),
      this.prisma.booking.count({ where: { agencyId } }),
      this.prisma.booking.count({ where: { agencyId, status: 'ACTIVE' } }),
    ]);
    return { totalCars, totalCustomers, totalBookings, activeBookings };
  }
}
