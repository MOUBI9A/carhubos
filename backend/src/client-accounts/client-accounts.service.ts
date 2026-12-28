import { BadRequestException, ConflictException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DEMO_SLUG } from '../auth/demo';
import { PrismaService } from '../prisma/prisma.service';
import { joinClient } from './join';
import { clientIdOf, linkIsGood, linkKey, type LinkedClient } from './link';

const TOO_OLD = { code: 'LINK_TOO_OLD', message: 'This link does not work any more. Ask the agency for a new one.' };

const CLIENT = {
  id: true, firstName: true, lastName: true, phone: true, email: true,
  user: { select: { id: true, isVerified: true } },
  agency: { select: { name: true, subdomain: true, deletedAt: true } },
  bookings: {
    where: { status: { not: 'CANCELLED' } },
    orderBy: { startDate: 'desc' as const },
    take: 1,
    select: { startDate: true, endDate: true, car: { select: { brand: true, model: true, imageUrl: true } } },
  },
};

/** The page of a client: made by the client alone, or opened with the link of an agency where they rent. */
@Injectable()
export class ClientAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  linkFor(client: LinkedClient): string {
    const site = (this.config.get<string>('PUBLIC_APP_URL') || 'http://localhost:3002').replace(/\/$/, '');
    return `${site}/my/${linkKey(client)}`;
  }

  /** For the agency: does this client have a page already, and if not, the link to send. */
  async stateOf(agencyId: string, customerId: string) {
    const c = await this.prisma.customer.findFirst({ where: { id: customerId, agencyId }, select: { id: true, phone: true, user: { select: { isVerified: true } } } });
    if (!c) throw new NotFoundException('Customer not found');
    return c.user?.isVerified ? { ready: true, link: null } : { ready: false, link: this.linkFor(c) };
  }

  private async read(key: string) {
    const id = clientIdOf(key);
    const client = id ? await this.prisma.customer.findUnique({ where: { id }, select: CLIENT }) : null;
    if (!client || client.agency.deletedAt || !linkIsGood(key, client)) throw new GoneException(TOO_OLD);
    return client;
  }

  /** What the page shows before the person has an account: only what they know already. */
  async open(key: string) {
    const c = await this.read(key);
    const rental = c.bookings[0];
    return {
      used: !!c.user?.isVerified,
      demo: c.agency.subdomain === DEMO_SLUG,
      firstName: c.firstName,
      name: `${c.firstName} ${c.lastName === '-' ? '' : c.lastName}`.trim(),
      email: c.user?.isVerified ? null : c.email,
      agency: c.agency.name,
      rental: rental ? { car: `${rental.car.brand} ${rental.car.model}`, photo: rental.car.imageUrl, from: rental.startDate, to: rental.endDate } : null,
    };
  }

  /** The client behind a link that still waits for its account. */
  async waiting(key: string) {
    const c = await this.read(key);
    if (c.agency.subdomain === DEMO_SLUG) throw new ConflictException({ code: 'DEMO_ONLY', message: 'This is an example.' });
    if (c.user?.isVerified) throw new ConflictException({ code: 'LINK_USED', message: 'This page is open already. Log in.' });
    return { id: c.id, phone: c.phone };
  }

  /** Somebody who has an account opens the link of one more agency. */
  async join(userId: string, key: string) {
    const c = await this.read(key);
    if (c.user?.id === userId) return { joined: true };
    const { id } = await this.waiting(key);
    await this.prisma.$transaction((tx) => joinClient(tx, id, userId));
    return { joined: true };
  }

  async profile(userId: string) {
    const [saved, last] = await Promise.all([
      this.prisma.clientProfile.findUnique({ where: { userId }, select: { phone: true, identityType: true, identityNumber: true, licenceNumber: true, birthDate: true } }),
      this.prisma.customer.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { phone: true } }),
    ]);
    return saved ? { ...saved, birthDate: saved.birthDate?.toISOString().slice(0, 10) ?? null } : { phone: last?.phone ?? '', identityType: 'CIN', identityNumber: null, licenceNumber: null, birthDate: null };
  }

  async saveProfile(userId: string, dto: { phone: string; identityType?: string; identityNumber?: string; licenceNumber?: string; birthDate?: string }) {
    const tidy = (s?: string) => s?.replace(/\s+/g, ' ').trim() || null;
    const phone = tidy(dto.phone);
    if (!phone) throw new BadRequestException('Write your phone number.');
    const data = { phone, identityType: dto.identityType ?? 'CIN', identityNumber: tidy(dto.identityNumber)?.toUpperCase() ?? null, licenceNumber: tidy(dto.licenceNumber), birthDate: dto.birthDate ? new Date(`${dto.birthDate}T00:00:00.000Z`) : null };
    await this.prisma.clientProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    // Agencies where this client said yes to wishes learn the day of the birthday.
    if (data.birthDate) await this.prisma.customer.updateMany({ where: { userId, offersOk: true, birthDate: null }, data: { birthDate: data.birthDate } });
    return this.profile(userId);
  }
}
