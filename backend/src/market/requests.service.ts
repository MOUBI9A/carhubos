import { phoneKey } from '../common/phone';
import { whatsappNumber } from '../common/whatsapp';
import { NO_ID_YET } from '../customers/id-number';
import { ExtraKind, extraPrice, quote, readRules } from '../prices/price-rules';
import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { BookingsService } from '../bookings/bookings.service';
import { EmailService } from '../email/email.service';
import { toEmailLocale } from '../email/verification-email';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { DEMO_SLUG } from '../auth/demo';
import { PrismaService } from '../prisma/prisma.service';
import { ClientAccountsService } from '../client-accounts/client-accounts.service';
import { joinClient } from '../client-accounts/join';
import { isRealAddress } from '../reminders/reminders.service';
import { checkStay, DAY_MS, today, toDate } from './days';
import type { AskForCarDto } from './dto/market.dto';
import { MarketService } from './market.service';
import { buildAcceptedEmail, buildNewRequestEmail } from './request-emails';

const MAX_A_DAY_PER_PHONE = 6;
const MAX_A_DAY_PER_AGENCY = 150;
/** Emails are free up to a daily limit that all agencies share. The bell still shows every request. */
const MAX_EMAILS_A_DAY_PER_AGENCY = 15;

const CAR = { select: { id: true, brand: true, model: true, year: true, licensePlate: true, imageUrl: true, status: true } } as const;


export { whatsappNumber };
const clean = (s: string | undefined, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const shortly = (c?: { id: string; firstName: string; lastName: string; status: string }) => c ? { id: c.id, name: `${c.firstName} ${c.lastName}`, blocked: c.status === 'BLACKLISTED' } : null;

/** Requests from visitors without an account, and the answer of the agency. */
@Injectable()
export class RequestsService {
  private readonly logger = new Logger(RequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly market: MarketService,
    private readonly bookings: BookingsService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
    private readonly entitlements: EntitlementsService,
    private readonly accounts: ClientAccountsService,
    private readonly jwt: JwtService,
    @Optional() private readonly push?: PushService,
  ) {}

  private get site() {
    return (this.config.get<string>('PUBLIC_APP_URL') || 'http://localhost:3002').replace(/\/$/, '');
  }

  /** The client account of the person who asks from the public pages, when they are logged in. */
  async whoAsks(session?: string): Promise<{ id: string; email: string } | null> {
    const claims = session ? await this.jwt.verifyAsync<{ sub: string; tv?: number; role: string; demo?: boolean }>(session).catch(() => null) : null;
    if (claims?.role !== 'RENTER' || claims.demo) return null;
    const user = await this.prisma.user.findUnique({ where: { id: claims.sub }, select: { id: true, email: true, isVerified: true, tokenVersion: true, closedAt: true } });
    return user?.isVerified && !user.closedAt && user.tokenVersion === (claims.tv ?? 0) ? { id: user.id, email: user.email } : null;
  }

  // ── Visitor ────────────────────────────────────────────────────────────────

  /** `userId`: the client account of the person who asks, when there is one. */
  async ask(dto: AskForCarDto, userId?: string) {
    const stay = checkStay(dto.from, dto.to);
    const name = clean(dto.name, 80);
    const phone = clean(dto.phone, 24);
    if (!name || phoneKey(phone).length < 8) throw new BadRequestException('Write your name and a phone number.');

    const car = await this.prisma.car.findFirst({
      where: { AND: [{ id: dto.carId }, this.market.carWhere(stay, { siteOn: true })] },
      include: { agency: { include: { users: { where: { role: 'OWNER' }, orderBy: { createdAt: 'asc' }, take: 1 } } } },
    });
    if (!car) throw new ConflictException('This car is not free on these days any more. Choose other days or another car.');
    const { agency } = car;
    // What the visitor saw is what the agency gets: the price list can change before the answer.
    const rules = readRules(agency.prices);
    const lines = [...new Set(dto.extras ?? [])].flatMap((kind) => {
      const e = rules.extras[kind];
      return e ? [{ kind, amount: extraPrice(e, stay.days) }] : [];
    });
    const rental = quote(Number(car.pricePerDay), stay.from, stay.to, rules).total;
    const answer = {
      agency: { name: agency.name, phone: agency.businessPhone, slug: agency.subdomain, isDemo: agency.isDemo },
      car: `${car.brand} ${car.model}`,
      from: stay.from,
      to: stay.to,
      total: new Prisma.Decimal(lines.reduce((sum, l) => sum + l.amount, rental)).toDecimalPlaces(2),
    };
    // A program filled the hidden field: it sees a normal answer, and nothing is saved.
    // On the public demo nobody would ever read it.
    if (dto.website || agency.subdomain === DEMO_SLUG) return answer;

    const since = new Date(Date.now() - DAY_MS);
    const recent = await this.prisma.webRequest.findMany({
      where: { createdAt: { gte: since }, agencyId: agency.id },
      select: { carId: true, phone: true, startDate: true, endDate: true, status: true },
      take: MAX_A_DAY_PER_AGENCY + 1,
    });
    const mine = recent.filter((r) => phoneKey(r.phone) === phoneKey(phone));
    const twice = mine.some(
      (r) => r.status === 'NEW' && r.carId === car.id && +r.startDate === +stay.start && +r.endDate === +stay.end,
    );
    if (twice) return answer; // The same button pressed two times.
    if (mine.length >= MAX_A_DAY_PER_PHONE || recent.length >= MAX_A_DAY_PER_AGENCY) {
      throw new HttpException('Too many requests today. Please call the agency.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const request = await this.prisma.webRequest.create({
      data: {
        agencyId: agency.id,
        carId: car.id,
        startDate: stay.start,
        endDate: stay.end,
        price: answer.total,
        name,
        phone,
        email: dto.email || null,
        message: clean(dto.message, 500) || null,
        place: clean(dto.place, 120) || null,
        time: dto.time || null,
        extras: lines.map((l) => `${l.kind}:${l.amount}`),
        locale: dto.locale ?? 'fr',
        source: dto.source ?? 'SITE',
        userId: userId ?? null,
      },
    });
    await this.tellTheAgency(request.id, agency, `${car.brand} ${car.model}`, { name, phone, stay, total: answer.total, tooMany: recent.length >= MAX_EMAILS_A_DAY_PER_AGENCY });
    return answer;
  }

  /** The bell and one email. The request is saved even when this fails. */
  private async tellTheAgency(
    id: string,
    agency: { id: string; contactEmail: string; emailLanguage: string; users: { name: string; email: string }[] },
    car: string,
    r: { name: string; phone: string; stay: { from: string; to: string; start: Date; end: Date }; total: Prisma.Decimal; tooMany: boolean },
  ) {
    try {
      const team = await this.prisma.user.findMany({
        where: { agencyId: agency.id, role: { in: ['OWNER', 'MANAGER', 'AGENT'] } },
        select: { id: true },
      });
      await tell(this.prisma, this.push, team.map((m) => m.id), {
        type: 'WEB_REQUEST',
        title: 'New request from your website',
        body: `${r.name}, ${car}, ${r.stay.from} → ${r.stay.to}`,
        relatedType: 'WebRequest',
        relatedId: id,
      });
      const owner = agency.users[0];
      const to = owner?.email ?? agency.contactEmail;
      if (r.tooMany || !isRealAddress(to) || !(await this.entitlements.take(agency.id, 'emails'))) return;
      await this.email.send(
        to,
        buildNewRequestEmail(
          { ownerName: owner?.name ?? '', client: r.name, phone: r.phone, car, from: r.stay.start, to: r.stay.end, price: `${r.total.toNumber()} MAD`, link: `${this.site}/dashboard/requests` },
          toEmailLocale(agency.emailLanguage),
        ),
      );
    } catch (err) {
      this.logger.error(`Could not announce website request ${id}: ${(err as Error).message}`);
    }
  }

  // ── Agency ─────────────────────────────────────────────────────────────────

  async list(agencyId: string) {
    const requests = await this.prisma.webRequest.findMany({
      where: { agencyId, OR: [{ status: 'NEW' }, { createdAt: { gte: new Date(Date.now() - 60 * DAY_MS) } }] },
      include: { car: CAR },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const waiting = requests.filter((r) => r.status === 'NEW');
    // Is each car still free? The answer changes while the request waits.
    const free = new Set(
      (
        await Promise.all(
          waiting.map((r) =>
            this.prisma.car
              .count({ where: { AND: [{ id: r.carId, agencyId }, this.market.carWhere({ from: r.startDate.toISOString().slice(0, 10), end: r.endDate }, {})] } })
              .then((n) => (n ? r.id : null)),
          ),
        )
      ).filter(Boolean),
    );
    const first = toDate(today());
    const known = await Promise.all(waiting.map(async (r) => [r.id, await this.withPhone(agencyId, r.phone, r.userId)] as const));
    const clients = new Map(known);
    return requests.map((r) => ({
      ...r,
      // The phone is already in the list of clients: the team sees whose it is before it says yes.
      client: shortly(clients.get(r.id)),
      whatsapp: whatsappNumber(r.phone),
      free: r.status !== 'NEW' || free.has(r.id),
      late: r.status === 'NEW' && r.startDate < first,
    }));
  }

  async count(agencyId: string) {
    return { waiting: await this.prisma.webRequest.count({ where: { agencyId, status: 'NEW' } }) };
  }

  /** "Yes": the visitor becomes a client, and the car is booked for these days. */
  async accept(agencyId: string, id: string, actorId: string) {
    const request = await this.take(agencyId, id, 'ACCEPTED', actorId);
    try {
      const customer = await this.clientFor(agencyId, request);
      const renterId = await this.linkAccount(customer, request);
      const extras = request.extras.map((line) => {
        const [kind, amount] = line.split(':');
        return { kind: kind as ExtraKind, amount: Number(amount) };
      });
      const booking = await this.bookings.create(
        agencyId,
        {
          carId: request.carId,
          customerId: customer.id,
          startDate: request.startDate.toISOString(),
          endDate: request.endDate.toISOString(),
          price: extras.reduce((sum, e) => sum - e.amount, request.price.toNumber()),
          // What the visitor asked for becomes the place and the hour of giving.
          givePlace: request.place ?? undefined,
          giveTime: request.time ?? undefined,
        },
        actorId,
        extras,
        false,
        true,
      );
      await this.bookings.updateStatus(agencyId, booking.id, 'APPROVED', actorId);
      if (renterId) await this.prisma.booking.update({ where: { id: booking.id }, data: { renterId } });
      if (renterId && !booking.renterId) await this.bookings.tellTheClient({ ...booking, renterId, car: request.car }, 'BOOKING_APPROVED');
      await this.prisma.webRequest.update({ where: { id }, data: { bookingId: booking.id } });
      await this.tellTheVisitor(id);
      return { bookingId: booking.id, customerId: customer.id };
    } catch (err) {
      // The car was taken meanwhile, or its papers ended: the request waits again.
      await this.prisma.webRequest.update({ where: { id }, data: { status: 'NEW', handledAt: null, handledById: null } });
      throw err;
    }
  }

  async decline(agencyId: string, id: string, actorId: string) {
    const r = await this.take(agencyId, id, 'DECLINED', actorId);
    if (r.userId) {
      await tell(this.prisma, this.push, [r.userId], {
        type: 'REQUEST_DECLINED',
        title: 'The agency cannot give you this car',
        body: `${r.car.brand} ${r.car.model}, ${r.startDate.toISOString().slice(0, 10)} → ${r.endDate.toISOString().slice(0, 10)}`,
        relatedType: 'WebRequest',
        relatedId: r.id,
      }).catch((err: Error) => this.logger.error(`Could not tell the client about ${id}: ${err.message}`));
    }
    return { ok: true };
  }

  /** One answer only, even when two people press at the same moment. */
  private async take(agencyId: string, id: string, status: 'ACCEPTED' | 'DECLINED', actorId: string) {
    const { count } = await this.prisma.webRequest.updateMany({
      where: { id, agencyId, status: 'NEW' },
      data: { status, handledAt: new Date(), handledById: actorId },
    });
    const request = await this.prisma.webRequest.findFirst({ where: { id, agencyId }, include: { car: CAR } });
    if (!request) throw new NotFoundException('Request not found');
    if (!count) throw new ConflictException('Somebody already answered this request.');
    return request;
  }

  private async withPhone(agencyId: string, phone: string, userId?: string | null) {
    const key = phoneKey(phone);
    // People write a phone in many ways, so only the digits are compared.
    const same = await this.prisma.$queryRaw<{ id: string; phone: string; firstName: string; lastName: string; status: string; userId: string | null }[]>`
      SELECT "id", "phone", "firstName", "lastName", "status", "userId" FROM "Customer"
      WHERE "agencyId" = ${agencyId} AND regexp_replace("phone", '\\D', '', 'g') LIKE ${`%${key.slice(-8)}`}
      ORDER BY "createdAt" LIMIT 20`;
    const all = same.filter((c) => phoneKey(c.phone) === key);
    return all.find((c) => userId && c.userId === userId) ?? all[0];
  }

  /** The client with this phone, or a new one. The ID number is asked when the car leaves. */
  private async clientFor(agencyId: string, r: { id: string; name: string; phone: string; email: string | null; userId: string | null }) {
    const known = await this.withPhone(agencyId, r.phone, r.userId);
    // Two people of one family can share a phone. Each account keeps its own rentals.
    if (known && !(known.userId && r.userId && known.userId !== r.userId)) return known;
    const [firstName, ...rest] = r.name.split(' ');
    // Somebody with an account wrote the numbers of their papers one time, for this moment.
    const mine = r.userId ? await this.prisma.clientProfile.findUnique({ where: { userId: r.userId } }) : null;
    const taken = mine?.identityNumber && (await this.prisma.customer.count({ where: { agencyId, identityNumber: mine.identityNumber } }));
    const number = taken ? null : mine?.identityNumber;
    return this.prisma.customer.create({
      data: {
        agencyId,
        firstName,
        lastName: rest.join(' ') || '-',
        phone: r.phone,
        email: r.email,
        identityType: number && mine ? mine.identityType : 'CIN',
        identityNumber: number ?? `${NO_ID_YET}${r.id.slice(0, 8).toUpperCase()}`,
        licenceNumber: mine?.licenceNumber ?? null,
        birthDate: mine?.birthDate ?? null,
      },
      select: { id: true, phone: true },
    });
  }

  /**
   * The rental appears in the account of the person who asked for it. Their older rentals do so only
   * when the email is the same: a phone number alone proves nothing.
   */
  private async linkAccount(customer: { id: string }, { userId }: { userId: string | null }): Promise<string | null> {
    if (!userId) return null;
    const [row, user] = await Promise.all([
      this.prisma.customer.findUnique({ where: { id: customer.id }, select: { userId: true, email: true } }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, isVerified: true } }),
    ]);
    if (row?.userId) return row.userId === userId ? userId : null;
    if (!user?.isVerified) return null;
    if (row?.email?.toLowerCase() === user.email.toLowerCase()) await joinClient(this.prisma, customer.id, userId);
    return userId;
  }

  /** The client does not want it any more. The agency sees it in its list. */
  async withdraw(userId: string, id: string) {
    const { count } = await this.prisma.webRequest.updateMany({ where: { id, userId, status: 'NEW' }, data: { status: 'WITHDRAWN', handledAt: new Date() } });
    if (!count) throw new ConflictException('Somebody already answered this request.');
    return { ok: true };
  }

  /** What a client account asked from agencies it did not know yet. An accepted one is a rental. */
  async ofUser(userId: string) {
    return this.prisma.webRequest.findMany({
      where: { userId, bookingId: null, status: { not: 'WITHDRAWN' }, createdAt: { gte: new Date(Date.now() - 60 * DAY_MS) }, endDate: { gte: toDate(today()) } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, status: true, startDate: true, endDate: true, price: true, car: { select: { brand: true, model: true, year: true, imageUrl: true } }, agency: { select: { name: true, businessPhone: true, isDemo: true } } },
    });
  }

  private async tellTheVisitor(id: string) {
    try {
      const r = await this.prisma.webRequest.findUnique({ where: { id }, include: { car: CAR, agency: true, booking: { select: { totalPrice: true, customer: { select: { id: true, phone: true, email: true } } } } } });
      if (!r || !isRealAddress(r.email) || !(await this.entitlements.take(r.agencyId, 'emails'))) return;
      const phone = whatsappNumber(r.agency.businessPhone);
      await this.email.send(
        r.email,
        buildAcceptedEmail(
          {
            client: r.name,
            agency: r.agency.name,
            car: `${r.car.brand} ${r.car.model}`,
            from: r.startDate,
            to: r.endDate,
            // What the client really pays: a loyal client or a gift made it lower than the website showed.
            price: `${(r.booking?.totalPrice ?? r.price).toNumber()} MAD`,
            whatsapp: phone ? `https://wa.me/${phone}` : null,
            site: `${this.site}/agency/${r.agency.subdomain ?? r.agencyId}`,
            // The link opens every rental of this client, so it goes only to the email the agency has for
            // them. Anybody can write the phone number of another person.
            page: r.userId
              ? `${this.site}/portal/history`
              : r.booking?.customer.email && r.booking.customer.email.trim().toLowerCase() === r.email.trim().toLowerCase()
                ? this.accounts.linkFor(r.booking.customer)
                : null,
          },
          toEmailLocale(r.locale),
        ),
      );
    } catch (err) {
      this.logger.error(`Could not write to the visitor of request ${id}: ${(err as Error).message}`);
    }
  }
}
