import { ConflictException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { EmailService } from '../email/email.service';
import { toEmailLocale } from '../email/verification-email';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { isRealAddress } from '../reminders/reminders.service';
import { buildReviewEmail, cleanComment, publicName } from './review-text';

const DAY_MS = 86_400_000;
const LINK_DAYS = 60;
/** What everybody may read. */
const PUBLIC = { answeredAt: { not: null }, hiddenAt: null } satisfies Prisma.ClientReviewWhereInput;

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly email: EmailService,
    @Optional() private readonly push?: PushService,
    @Optional() private readonly entitlements?: EntitlementsService,
  ) {}

  private link(token: string) {
    return `${(this.config.get<string>('PUBLIC_APP_URL') || 'http://localhost:3002').replace(/\/$/, '')}/review/${token}`;
  }

  // ── Agency ────────────────────────────────────────────────────────────────

  /** The link for one client. The same booking always gets the same link, and answers one time. */
  async ask(agencyId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, agencyId }, select: { status: true, clientReview: true } });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.status !== 'COMPLETED') throw new ConflictException('The car is not back yet.');
    const old = booking.clientReview;
    // An old link that was never used starts again, so a link we give always works.
    if (old && !old.answeredAt && old.createdAt.getTime() < Date.now() - (LINK_DAYS / 2) * DAY_MS) await this.prisma.clientReview.update({ where: { id: old.id }, data: { createdAt: new Date() } });
    const row = old ?? (await this.prisma.clientReview.upsert({ where: { bookingId }, create: { bookingId, agencyId, token: randomBytes(24).toString('base64url') }, update: {} }));
    return { link: this.link(row.token), rating: row.rating, comment: row.comment };
  }

  async mine(agencyId: string) {
    const [rows, score] = await Promise.all([
      this.prisma.clientReview.findMany({
        where: { agencyId, answeredAt: { not: null } },
        orderBy: { answeredAt: 'desc' },
        take: 300,
        select: { id: true, rating: true, comment: true, name: true, answeredAt: true, reply: true, hiddenAt: true, bookingId: true, booking: { select: { car: { select: { brand: true, model: true } }, customer: { select: { firstName: true, lastName: true } } } } },
      }),
      this.score(agencyId),
    ]);
    return { ...score, rows: rows.map(({ booking: b, ...r }) => ({ ...r, car: `${b.car.brand} ${b.car.model}`, client: `${b.customer.firstName} ${b.customer.lastName}` })) };
  }

  /** The agency may answer in public. It cannot change or remove what the client wrote. */
  async reply(agencyId: string, id: string, text: string) {
    const reply = cleanComment(text);
    const { count } = await this.prisma.clientReview.updateMany({ where: { id, agencyId, answeredAt: { not: null } }, data: { reply, repliedAt: reply ? new Date() : null } });
    if (!count) throw new NotFoundException('Review not found');
    return { reply };
  }

  // ── Client, with the private link ─────────────────────────────────────────

  async byLink(token: string) {
    const row = await this.find(token);
    const { booking: b } = row;
    return {
      agency: { name: b.agency.name, logoUrl: b.agency.logoUrl, color: b.agency.siteColor, isDemo: b.agency.isDemo },
      car: `${b.car.brand} ${b.car.model}`,
      name: row.name ?? publicName(b.customer.firstName, b.customer.lastName),
      rating: row.rating,
      comment: row.comment,
      done: !!row.answeredAt,
    };
  }

  async answer(token: string, rating: number, comment?: string) {
    const row = await this.find(token);
    const { booking: b } = row;
    const { count } = await this.prisma.clientReview.updateMany({
      where: { id: row.id, answeredAt: null },
      data: { rating, comment: cleanComment(comment), name: publicName(b.customer.firstName, b.customer.lastName), answeredAt: new Date() },
    });
    if (!count) throw new ConflictException('You already gave your opinion. Thank you.');
    try {
      const team = await this.prisma.user.findMany({ where: { agencyId: row.agencyId, role: { in: ['OWNER', 'MANAGER'] } }, select: { id: true } });
      await tell(this.prisma, this.push, team.map((m) => m.id), { type: 'NEW_REVIEW', title: 'A client wrote a review', body: `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)} ${b.customer.firstName}, ${b.car.brand} ${b.car.model}`, relatedType: 'Review', relatedId: row.id });
    } catch (err) {
      this.logger.error(`Could not announce review ${row.id}: ${(err as Error).message}`);
    }
    return this.byLink(token);
  }

  // ── Websites and marketplace ──────────────────────────────────────────────

  async forSite(agencyId: string) {
    const [score, latest] = await Promise.all([
      this.score(agencyId),
      this.prisma.clientReview.findMany({ where: { agencyId, ...PUBLIC }, orderBy: { answeredAt: 'desc' }, take: 9, select: { id: true, rating: true, comment: true, name: true, answeredAt: true, reply: true, booking: { select: { car: { select: { brand: true, model: true } } } } } }),
    ]);
    // Words first: a review with a sentence helps more than stars alone.
    const items = latest.map(({ booking, ...r }) => ({ ...r, car: `${booking.car.brand} ${booking.car.model}` })).sort((a, b) => Number(!!b.comment) - Number(!!a.comment));
    return { ...score, items };
  }

  /** The stars beside the name of each agency on the marketplace. */
  async scores(agencyIds: string[]): Promise<Map<string, { average: number; count: number }>> {
    if (!agencyIds.length) return new Map();
    const rows = await this.prisma.clientReview.groupBy({ by: ['agencyId'], where: { agencyId: { in: agencyIds }, ...PUBLIC }, _avg: { rating: true }, _count: { _all: true } });
    return new Map(rows.map((r) => [r.agencyId, { average: round(r._avg.rating), count: r._count._all }]));
  }
  private async score(agencyId: string) {
    return (await this.scores([agencyId])).get(agencyId) ?? { average: 0, count: 0 };
  }

  // ── The CarHub team ───────────────────────────────────────────────────────

  async all() {
    const rows = await this.prisma.clientReview.findMany({ where: { answeredAt: { not: null } }, orderBy: { answeredAt: 'desc' }, take: 200, select: { id: true, rating: true, comment: true, name: true, answeredAt: true, reply: true, hiddenAt: true, agency: { select: { id: true, name: true } } } });
    return { rows };
  }
  /** Only for insults, private data or a false review; a bad opinion stays. */
  async hide(id: string, hidden: boolean) {
    const { count } = await this.prisma.clientReview.updateMany({ where: { id, answeredAt: { not: null } }, data: { hiddenAt: hidden ? new Date() : null } });
    if (!count) throw new NotFoundException('Review not found');
    return { hidden };
  }

  // ── Every morning ─────────────────────────────────────────────────────────

  /** One email, the day after the car came back. Agencies that turned off emails to clients send none. */
  async daily(): Promise<number> {
    const now = Date.now();
    const back = await this.prisma.booking.findMany({
      where: {
        status: 'COMPLETED',
        updatedAt: { gte: new Date(now - 4 * DAY_MS), lte: new Date(now - DAY_MS / 2) },
        // Not an old rental that somebody only corrected yesterday.
        endDate: { gte: new Date(now - 14 * DAY_MS) },
        OR: [{ clientReview: null }, { clientReview: { answeredAt: null } }],
        customer: { email: { not: null } },
        agency: { deletedAt: null, status: 'ACTIVE', isDemo: false, remindClients: true, siteOn: true },
      },
      select: { id: true, agencyId: true, car: { select: { brand: true, model: true } }, customer: { select: { firstName: true, email: true } }, agency: { select: { name: true, emailLanguage: true } } },
      take: 300,
    });
    let sent = 0;
    for (const b of back) {
      if (!isRealAddress(b.customer.email)) continue;
      // The same note as the other reminders: one email for one rental, whatever happens.
      const key = `review:${b.id}`;
      if (!(await this.prisma.sentReminder.createMany({ data: [{ key, agencyId: b.agencyId }], skipDuplicates: true })).count) continue;
      if (this.entitlements && !(await this.entitlements.take(b.agencyId, 'emails'))) continue;
      const { link } = await this.ask(b.agencyId, b.id);
      const mail = buildReviewEmail({ clientName: b.customer.firstName, agency: b.agency.name, car: `${b.car.brand} ${b.car.model}`, link }, toEmailLocale(b.agency.emailLanguage));
      const result = await this.email.send(b.customer.email, mail);
      if (result?.success) sent++;
      else this.logger.warn(`The question for booking ${b.id} was not sent`);
    }
    return sent;
  }

  private async find(token: string) {
    const row = /^[\w-]{20,64}$/.test(token)
      ? await this.prisma.clientReview.findUnique({ where: { token }, include: { booking: { select: { car: { select: { brand: true, model: true } }, customer: { select: { firstName: true, lastName: true } }, agency: { select: { name: true, logoUrl: true, siteColor: true, isDemo: true, deletedAt: true } } } } } })
      : null;
    if (!row || row.booking.agency.deletedAt || row.createdAt.getTime() < Date.now() - LINK_DAYS * DAY_MS) throw new NotFoundException('This link does not work any more.');
    return row;
  }
}

const round = (n: number | null) => Math.round((n ?? 0) * 10) / 10;
