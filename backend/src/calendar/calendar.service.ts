import { Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { calendarFeed } from './calendar-feed';

const TOKEN = /^[A-Za-z0-9_-]{32}$/;
const DAY_MS = 86_400_000;

/**
 * An agency can see its rentals in the calendar of a phone. The link holds a long secret:
 * who has the link reads the calendar, nothing else. The agency can change the link or turn it off.
 */
@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService) {}

  async link(agencyId: string) {
    const agency = await this.prisma.agency.findFirst({ where: { id: agencyId, deletedAt: null }, select: { calendarToken: true } });
    if (!agency) throw new NotFoundException('Agency not found');
    return { on: !!agency.calendarToken, token: agency.calendarToken };
  }

  /** Turns the link on. Called again, it makes a new link: the old one stops at once. */
  async open(agencyId: string) {
    const token = randomBytes(24).toString('base64url');
    await this.prisma.agency.update({ where: { id: agencyId }, data: { calendarToken: token } });
    return { on: true, token };
  }

  async close(agencyId: string) {
    await this.prisma.agency.update({ where: { id: agencyId }, data: { calendarToken: null } });
    return { on: false, token: null };
  }

  /** The file a calendar app asks for, about every hour. A wrong or old link finds nothing. */
  async feed(token: string, now = new Date()): Promise<string> {
    if (!TOKEN.test(token)) throw new NotFoundException();
    const agency = await this.prisma.agency.findFirst({
      where: { calendarToken: token, deletedAt: null },
      select: { id: true, name: true, emailLanguage: true },
    });
    if (!agency) throw new NotFoundException();
    const rentals = await this.prisma.booking.findMany({
      where: {
        agencyId: agency.id,
        status: { in: ['REQUESTED', 'APPROVED', 'ACTIVE', 'OVERDUE', 'COMPLETED'] },
        endDate: { gte: new Date(now.getTime() - 30 * DAY_MS) },
        startDate: { lte: new Date(now.getTime() + 180 * DAY_MS) },
      },
      select: {
        id: true,
        startDate: true,
        endDate: true,
        status: true,
        updatedAt: true,
        givePlace: true,
        giveTime: true,
        backPlace: true,
        backTime: true,
        car: { select: { brand: true, model: true, licensePlate: true } },
        customer: { select: { firstName: true, lastName: true } },
      },
      orderBy: { startDate: 'asc' },
      take: 1000,
    });
    return calendarFeed(agency.name, rentals, agency.emailLanguage ?? 'fr', now);
  }
}
