import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PublicPhotosService } from '../media/public-photos.service';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, DAY_MS, today } from './days';
import type { UpdateWebsiteDto } from './dto/website.dto';
import { isReservedSlug } from './slug';

const FIELDS = {
  id: true,
  name: true,
  subdomain: true,
  city: true,
  address: true,
  businessPhone: true,
  logoUrl: true,
  coverUrl: true,
  tagline: true,
  about: true,
  siteColor: true,
  siteOn: true,
  marketOn: true,
  isDemo: true,
  openDays: true,
  openFrom: true,
  openTo: true,
  services: true,
  minAge: true,
  licenseYears: true,
  instagram: true,
  facebook: true,
  tiktok: true,
} satisfies Prisma.AgencySelect;

/** "https://www.instagram.com/atlas.rent/?hl=fr", "@atlas.rent" and "atlas.rent" are the same account. */
export function accountName(value: string): string | null {
  const last = value
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
    .split('/')
    .pop()!
    .replace(/^@/, '');
  if (!last) return null;
  if (!/^[\p{L}\p{N}._-]{1,80}$/u.test(last)) throw new BadRequestException('Write only the name of the account, for example atlas.rent');
  return last;
}

/** "My website" in the dashboard. */
@Injectable()
export class WebsiteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly photos: PublicPhotosService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async mine(agencyId: string) {
    const first = addDays(today(), -29);
    const [agency, visits, requests, waiting, cars, withPhoto, cheapest] = await Promise.all([
      this.prisma.agency.findFirst({ where: { id: agencyId, deletedAt: null }, select: FIELDS }),
      this.prisma.siteVisit.aggregate({ _sum: { views: true }, where: { agencyId, day: { gte: first } } }),
      this.prisma.webRequest.count({ where: { agencyId, createdAt: { gte: new Date(Date.now() - 30 * DAY_MS) } } }),
      this.prisma.webRequest.count({ where: { agencyId, status: 'NEW' } }),
      this.prisma.car.count({ where: { agencyId, onWebsite: true, status: { in: ['AVAILABLE', 'RENTED'] } } }),
      this.prisma.car.count({ where: { agencyId, onWebsite: true, status: { in: ['AVAILABLE', 'RENTED'] }, imageUrl: { not: null } } }),
      this.prisma.car.findFirst({
        where: { agencyId, onWebsite: true, status: { in: ['AVAILABLE', 'RENTED'] } },
        orderBy: { pricePerDay: 'asc' },
        select: { pricePerDay: true },
      }),
    ]);
    if (!agency) throw new NotFoundException('Agency not found');
    const { subdomain, ...rest } = agency;
    return { ...rest, slug: subdomain, fromPrice: cheapest?.pricePerDay ?? null, stats: { visits: visits._sum.views ?? 0, requests, waiting, cars, withPhoto } };
  }

  async update(agencyId: string, dto: UpdateWebsiteDto, actorId: string) {
    const { slug, minAge, licenseYears, instagram, facebook, tiktok, ...rest } = dto;
    const data: Prisma.AgencyUpdateInput = { ...rest };
    const text = ['address', 'businessPhone', 'tagline', 'about'] as const;
    for (const key of text) if (dto[key] !== undefined) data[key] = dto[key]!.trim() || null;
    if (dto.city !== undefined) {
      if (!dto.city.trim()) throw new BadRequestException('Write the city of your agency.');
      data.city = dto.city.trim();
    }
    if (minAge !== undefined) data.minAge = minAge || null;
    if (licenseYears !== undefined) data.licenseYears = licenseYears || null;
    if (instagram !== undefined) data.instagram = accountName(instagram);
    if (facebook !== undefined) data.facebook = accountName(facebook);
    if (tiktok !== undefined) data.tiktok = accountName(tiktok);
    if (slug !== undefined) {
      if (isReservedSlug(slug)) throw new ConflictException('This web name is taken. Choose another one.');
      const other = await this.prisma.agency.findFirst({ where: { subdomain: slug, id: { not: agencyId } }, select: { id: true } });
      if (other) throw new ConflictException('This web name is taken. Choose another one.');
      data.subdomain = slug;
    }
    try {
      await this.prisma.agency.update({ where: { id: agencyId }, data });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('This web name is taken. Choose another one.');
      }
      throw err;
    }
    await this.auditLogs.log(agencyId, actorId, 'UPDATE_WEBSITE', 'AGENCY', agencyId, null, dto);
    return this.mine(agencyId);
  }

  async setPhoto(agencyId: string, kind: 'cover' | 'logo', file: { buffer: Buffer } | undefined) {
    const field = kind === 'cover' ? 'coverUrl' : 'logoUrl';
    const before = await this.prisma.agency.findUnique({ where: { id: agencyId }, select: { coverUrl: true, logoUrl: true } });
    const url = await this.photos.save(agencyId, kind, file);
    await this.prisma.agency.update({ where: { id: agencyId }, data: { [field]: url } });
    await this.photos.remove(agencyId, before?.[field]);
    return this.mine(agencyId);
  }

  async removePhoto(agencyId: string, kind: 'cover' | 'logo') {
    const field = kind === 'cover' ? 'coverUrl' : 'logoUrl';
    const before = await this.prisma.agency.findUnique({ where: { id: agencyId }, select: { coverUrl: true, logoUrl: true } });
    await this.prisma.agency.update({ where: { id: agencyId }, data: { [field]: null } });
    await this.photos.remove(agencyId, before?.[field]);
    return this.mine(agencyId);
  }
}
