import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { addDays, today } from '../market/days';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { placeOf } from './places';

/** The visitors of the public demo share one door: no more than this many messages from it in a day. */
const DEMO_MESSAGES_A_DAY = 40;

export interface Writer {
  id: string;
  agencyId?: string | null;
  role?: string | null;
  demo?: boolean;
}

/**
 * Two ways to learn what is hard in CarHub:
 * the words a team member sends us ("Tell us what is hard"), and how often each kind of page is opened.
 * The second holds numbers only: no person, no agency, no device.
 */
@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly push?: PushService,
  ) {}

  async write(writer: Writer, text: string, page: string) {
    // The database refuses the empty letter (U+0000).
    const words = text.split('\u0000').join('').trim();
    if (words.length < 3) throw new BadRequestException('Write a few words.');
    if (writer.demo) {
      const since = new Date(Date.now() - 86_400_000);
      const fromDemo = await this.prisma.feedback.count({ where: { demo: true, createdAt: { gte: since } } });
      if (fromDemo >= DEMO_MESSAGES_A_DAY) return { sent: true };
    }
    const saved = await this.prisma.feedback.create({
      data: {
        text: words.slice(0, 1000),
        page: placeOf(page) ?? '/',
        role: writer.role ?? null,
        demo: !!writer.demo,
        userId: writer.demo ? null : writer.id,
        agencyId: writer.agencyId ?? null,
      },
      select: { id: true },
    });
    // The people who run CarHub see it on their bell; a problem there never stops the message.
    const team = await this.prisma.user.findMany({ where: { role: 'ROOT_ADMIN' }, select: { id: true } });
    await tell(this.prisma, this.push, team.map((t) => t.id), { type: 'FEEDBACK', title: 'An agency wrote to you', body: words.slice(0, 120), relatedType: 'Feedback', relatedId: saved.id }).catch(() => undefined);
    return { sent: true };
  }

  /** For the person who runs CarHub: the newest first, with who wrote. */
  async list() {
    const items = await this.prisma.feedback.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { id: true, text: true, page: true, role: true, demo: true, userId: true, readAt: true, createdAt: true, agency: { select: { id: true, name: true } } },
    });
    const ids = [...new Set(items.map((i) => i.userId).filter((id): id is string => !!id))];
    const people = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } }) : [];
    const byId = new Map(people.map((p) => [p.id, p]));
    return {
      unread: items.filter((i) => !i.readAt).length,
      items: items.map(({ userId, ...i }) => ({ ...i, from: userId ? byId.get(userId) ?? null : null })),
    };
  }

  async read(id: string) {
    await this.prisma.feedback.updateMany({ where: { id, readAt: null }, data: { readAt: new Date() } });
    return { read: true };
  }

  /** One more opening of a kind of page today. A page we do not know is not counted. */
  async opened(path: string): Promise<void> {
    const place = placeOf(path);
    if (!place) return;
    const day = today();
    await this.prisma.pageOpen.upsert({
      where: { day_place: { day, place } },
      create: { day, place, opens: 1 },
      update: { opens: { increment: 1 } },
    });
  }

  /**
   * The last 30 days in numbers: which pages are opened, and how far new agencies go after the first page.
   * The steps after "account made" are counted from what exists, for agencies made in these days.
   */
  async usage(now = new Date()) {
    const from = addDays(today(now), -29);
    const since = new Date(`${from}T00:00:00.000Z`);
    const born = { createdAt: { gte: since }, isDemo: false, deletedAt: null };
    const [pages, made, verified, ready, withCar, withBooking] = await Promise.all([
      this.prisma.pageOpen.groupBy({ by: ['place'], where: { day: { gte: from } }, _sum: { opens: true } }),
      this.prisma.agency.count({ where: born }),
      this.prisma.agency.count({ where: { ...born, users: { some: { role: 'OWNER', emailVerifiedAt: { not: null } } } } }),
      this.prisma.agency.count({ where: { ...born, onboardingStatus: 'COMPLETED' } }),
      this.prisma.agency.count({ where: { ...born, cars: { some: {} } } }),
      this.prisma.agency.count({ where: { ...born, bookings: { some: {} } } }),
    ]);
    const opens = new Map(pages.map((p) => [p.place, p._sum.opens ?? 0]));
    const inApp = [...opens].filter(([place]) => /^\/(dashboard|agent)(\/|$)/.test(place)).sort((a, b) => b[1] - a[1]);
    return {
      days: 30,
      steps: [
        { key: 'landing', count: opens.get('/landing') ?? 0 },
        { key: 'demo', count: opens.get('/demo') ?? 0 },
        { key: 'signup', count: opens.get('/signup') ?? 0 },
        { key: 'made', count: made },
        { key: 'verified', count: verified },
        { key: 'ready', count: ready },
        { key: 'car', count: withCar },
        { key: 'booking', count: withBooking },
      ],
      market: { cars: opens.get('/cars') ?? 0, car: opens.get('/cars/car') ?? 0, agency: opens.get('/agency') ?? 0, agencyCar: opens.get('/agency/car') ?? 0 },
      pages: inApp.slice(0, 12).map(([place, count]) => ({ place, count })),
      quiet: inApp.slice(12).length,
    };
  }
}
