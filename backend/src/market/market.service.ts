import { quote, readRules } from '../prices/price-rules';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { planHasFeature } from '../common/plans';
import { DomainsService } from '../domains/domains.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewsService } from '../reviews/reviews.service';
import { CATEGORIES, categoryOf, type Category } from './category';
import { addDays, readStay, today, toDate, type Stay } from './days';
import type { MarketQueryDto } from './dto/market.dto';

/** Bookings that keep a car busy. A late car is busy until it is back, whatever the plan said. */
const BUSY = ['REQUESTED', 'APPROVED', 'ACTIVE'];
/** Everything is sorted and counted in memory; far above what the marketplace holds today. */
const MAX_CARS = 3000;
const PAGE_SIZE = 24;
const CALENDAR_DAYS = 120;

/** Only what a stranger may see: never the plate, the kilometres, the papers or an email. */
const CAR_FIELDS = {
  id: true,
  brand: true,
  model: true,
  year: true,
  imageUrl: true,
  photos: true,
  category: true,
  seats: true,
  fuelType: true,
  gearbox: true,
  pricePerDay: true,
  createdAt: true,
  agency: { select: { id: true, name: true, subdomain: true, city: true, logoUrl: true, isDemo: true, prices: true } },
} satisfies Prisma.CarSelect;

type CarRow = Prisma.CarGetPayload<{ select: typeof CAR_FIELDS }>;

const SITE_FIELDS = {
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
  prices: true,
  openDays: true,
  openFrom: true,
  openTo: true,
  services: true,
  minAge: true,
  licenseYears: true,
  instagram: true,
  facebook: true,
  tiktok: true,
  isDemo: true,
  marketOn: true,
  emailLanguage: true,
  readySubdomain: true,
  domain: { select: { host: true, status: true } },
} satisfies Prisma.AgencySelect;

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

@Injectable()
export class MarketService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly reviews: ReviewsService,
  ) {}

  /** A car that can really leave on these days: free, with valid papers, from an agency that is open. */
  carWhere(stay: Pick<Stay, 'from' | 'end'>, agency: Prisma.AgencyWhereInput): Prisma.CarWhereInput {
    return {
      onWebsite: true,
      pricePerDay: { gt: 0 },
      status: { in: ['AVAILABLE', 'RENTED'] },
      agency: { deletedAt: null, status: 'ACTIVE', ...agency },
      documents: { none: { isMandatory: true, OR: [{ status: 'EXPIRED' }, { expiryDate: { lt: new Date() } }] } },
      bookings: {
        none: {
          OR: [
            { status: 'OVERDUE' },
            // A car that comes back in the morning can leave again the same day.
            { status: { in: BUSY }, startDate: { lt: stay.end }, endDate: { gte: toDate(addDays(stay.from, 1)) } },
          ],
        },
      },
    };
  }

  private card(car: CarRow, stay: Stay, stars?: { average: number; count: number }) {
    const { agency, createdAt, photos, imageUrl, ...rest } = car;
    const price = quote(Number(car.pricePerDay), stay.from, stay.to, readRules(agency.prices));
    return {
      ...rest,
      category: categoryOf(car),
      photos: photos.length ? photos : imageUrl ? [imageUrl] : [],
      total: price.total,
      // "-10% for a week" on the card.
      off: price.off,
      agency: {
        name: agency.name,
        slug: agency.subdomain,
        city: agency.city.trim(),
        logoUrl: agency.logoUrl,
        isDemo: agency.isDemo,
        ...(stars && { stars }),
      },
    };
  }

  /** The marketplace, or the cars of one agency when `slug` is given. */
  async search(query: MarketQueryDto, slug?: string) {
    const stay = readStay(query.from, query.to);
    const rows = await this.prisma.car.findMany({
      where: this.carWhere(stay, slug ? { subdomain: slug, siteOn: true } : { marketOn: true, siteOn: true, subdomain: { not: null } }),
      select: CAR_FIELDS,
      take: MAX_CARS,
    });
    const all = rows.map((row) => ({ row, kind: categoryOf(row), town: plain(row.agency.city) }));

    // Each count answers "how many if I press this?", so it ignores its own filter only.
    const tests = {
      city: query.city ? (c: (typeof all)[number]) => c.town === plain(query.city!) : null,
      type: query.type ? (c: (typeof all)[number]) => c.kind === query.type : null,
      gearbox: query.gearbox ? (c: (typeof all)[number]) => c.row.gearbox === query.gearbox : null,
      fuel: query.fuel ? (c: (typeof all)[number]) => c.row.fuelType === query.fuel : null,
      price: query.maxPrice ? (c: (typeof all)[number]) => c.row.pricePerDay.lte(query.maxPrice!) : null,
    };
    const pass = (skip?: keyof typeof tests) =>
      all.filter((c) => (Object.keys(tests) as (keyof typeof tests)[]).every((k) => k === skip || !tests[k] || tests[k](c)));

    const cities = new Map<string, { name: string; count: number }>();
    for (const c of pass('city')) {
      const known = cities.get(c.town);
      if (known) known.count++;
      else cities.set(c.town, { name: c.row.agency.city.trim(), count: 1 });
    }
    const kinds = pass('type');
    const found = pass().sort((a, b) => {
      // Real agencies come before the example ones, cars with a photo before the others.
      const demo = Number(a.row.agency.isDemo) - Number(b.row.agency.isDemo);
      const photo = Number(!a.row.imageUrl) - Number(!b.row.imageUrl);
      const price = a.row.pricePerDay.comparedTo(b.row.pricePerDay);
      if (query.sort === 'price-high') return -price || demo;
      if (query.sort === 'new') return b.row.createdAt.getTime() - a.row.createdAt.getTime();
      return demo || photo || price || a.row.id.localeCompare(b.row.id);
    });

    const page = Math.max(1, query.page ?? 1);
    const shown = found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const stars = await this.reviews.scores([...new Set(shown.map((c) => c.row.agency.id))]);
    return {
      from: stay.from,
      to: stay.to,
      days: stay.days,
      total: found.length,
      page,
      pages: Math.max(1, Math.ceil(found.length / PAGE_SIZE)),
      items: shown.map((c) => this.card(c.row, stay, stars.get(c.row.agency.id))),
      cities: [...cities.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      types: CATEGORIES.map((type: Category) => ({ type, count: kinds.filter((c) => c.kind === type).length })),
      agencies: new Set(all.map((c) => c.row.agency.subdomain)).size,
    };
  }

  /** One car, with the days it is taken, so a visitor can choose other days. */
  async car(id: string, query: { from?: string; to?: string }) {
    const stay = readStay(query.from, query.to);
    const first = today();
    const car = await this.prisma.car.findFirst({
      where: {
        id,
        onWebsite: true,
        status: { in: ['AVAILABLE', 'RENTED'] },
        agency: { deletedAt: null, status: 'ACTIVE', siteOn: true, subdomain: { not: null } },
      },
      select: {
        ...CAR_FIELDS,
        agency: { select: SITE_FIELDS },
        bookings: {
          where: {
            OR: [
              { status: 'OVERDUE' },
              { status: { in: BUSY }, endDate: { gte: toDate(first) }, startDate: { lt: toDate(addDays(first, CALENDAR_DAYS)) } },
            ],
          },
          select: { startDate: true, endDate: true, status: true },
          orderBy: { startDate: 'asc' },
        },
      },
    });
    if (!car) throw new NotFoundException('Car not found');

    const { bookings, agency, ...rest } = car;
    const free = await this.prisma.car.count({ where: { AND: [{ id }, this.carWhere(stay, { siteOn: true })] } });
    const { emailLanguage, marketOn, prices, ...site } = agency;
    const rules = readRules(prices);
    return {
      ...this.card({ ...rest, agency }, stay),
      // The page counts again when the visitor presses other days.
      rules,
      from: stay.from,
      to: stay.to,
      days: stay.days,
      free: free > 0,
      // Only days, never who has the car.
      busy: bookings.map((b) => ({
        from: b.startDate.toISOString().slice(0, 10),
        to: b.status === 'OVERDUE' ? addDays(first, 1) : b.endDate.toISOString().slice(0, 10),
      })),
      agency: { ...(await this.home(agency.id, site)), language: emailLanguage, onMarket: marketOn, stars: (await this.reviews.scores([agency.id])).get(agency.id) },
    };
  }

  /** The website of one agency. */
  async site(slug: string) {
    const agency = await this.prisma.agency.findFirst({
      // Old links used the id of the agency when it had no web name.
      where: { OR: [{ subdomain: slug.toLowerCase() }, { id: slug }], deletedAt: null, status: 'ACTIVE', siteOn: true, subdomain: { not: null } },
      select: SITE_FIELDS,
    });
    if (!agency) throw new NotFoundException('Agency not found');
    const cars = await this.prisma.car.findMany({
      where: { agencyId: agency.id, onWebsite: true, status: { in: ['AVAILABLE', 'RENTED'] } },
      select: { imageUrl: true, pricePerDay: true },
      orderBy: { pricePerDay: 'asc' },
      take: 500,
    });
    const { id, emailLanguage, marketOn, prices, ...site } = agency;
    return {
      ...(await this.home(id, site)),
      city: site.city.trim(),
      language: emailLanguage,
      onMarket: marketOn,
      reviews: await this.reviews.forSite(id),
      cars: cars.length,
      fromPrice: cars[0]?.pricePerDay ?? null,
      // Without its own cover, the website opens on the best car of the agency.
      coverUrl: site.coverUrl ?? [...cars].reverse().find((c) => c.imageUrl)?.imageUrl ?? null,
      hasCover: !!site.coverUrl,
    };
  }

  /** The address people should see and share, and whether the website may leave out our name. */
  private async home<T extends { subdomain: string | null; readySubdomain: string | null; domain: { host: string; status: string } | null }>(agencyId: string, agency: T) {
    const { subdomain, readySubdomain, domain, ...rest } = agency;
    const { features } = await this.entitlements.getEntitlements(agencyId);
    return {
      ...rest,
      slug: subdomain,
      url: DomainsService.address({ subdomain, readySubdomain, domain }, planHasFeature(features, 'own_domain')),
      // Only a plan that says so: during the beta every website still names CarHub.
      hideBrand: features.includes('no_branding'),
    };
  }

  /** Counts one opening of the website. Only a number per day is kept. */
  async visit(slug: string): Promise<void> {
    const agency = await this.prisma.agency.findFirst({ where: { subdomain: slug, deletedAt: null, siteOn: true }, select: { id: true } });
    if (!agency) return;
    const day = today();
    await this.prisma.siteVisit.upsert({
      where: { agencyId_day: { agencyId: agency.id, day } },
      create: { agencyId: agency.id, day, views: 1 },
      update: { views: { increment: 1 } },
    });
  }

  /** For search engines: real agencies only. */
  async addresses() {
    const agencies = await this.prisma.agency.findMany({
      where: { deletedAt: null, status: 'ACTIVE', siteOn: true, isDemo: false, subdomain: { not: null }, cars: { some: { onWebsite: true } } },
      select: {
        id: true,
        subdomain: true,
        readySubdomain: true,
        domain: { select: { host: true, status: true } },
        updatedAt: true,
        marketOn: true,
        cars: { where: { onWebsite: true, status: { in: ['AVAILABLE', 'RENTED'] } }, select: { id: true, updatedAt: true }, take: 500 },
      },
      take: 2000,
    });
    // An agency with its own address has its own list of pages there.
    const own = `${(process.env.PUBLIC_APP_URL || 'http://localhost:3002').replace(/\/$/, '')}/`;
    return agencies.map((a) => ({ slug: a.subdomain, updatedAt: a.updatedAt, here: DomainsService.address(a, true).startsWith(own), cars: a.marketOn ? a.cars : [] }));
  }
}
