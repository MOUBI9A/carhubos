import { Injectable, NotFoundException } from '@nestjs/common';
import { dayKey } from '../analytics/day';
import { whatsappNumber } from '../market/requests.service';
import { ClientAccountsService } from '../client-accounts/client-accounts.service';
import { PrismaService } from '../prisma/prisma.service';
import { KINDS, localeFor, messageText, type MessageKind, type MessageLocale } from './texts';

const DAY = 86_400_000;
/** Nobody writes about something older than this. */
const CONFIRM_DAYS = 3;
const THANKS_DAYS = 2;
const LATE_DAYS = 30;

interface Rental {
  status: string;
  startDate: Date;
  endDate: Date;
  createdAt: Date;
}

/** The one message that fits this rental today, or nothing. */
export function kindFor(b: Rental, now: Date): MessageKind | null {
  const today = dayKey(now);
  const tomorrow = dayKey(new Date(now.getTime() + DAY));
  const start = b.startDate.toISOString().slice(0, 10);
  const end = b.endDate.toISOString().slice(0, 10);
  const back = (days: number) => dayKey(new Date(now.getTime() - days * DAY));
  if (b.status === 'APPROVED') {
    if (start === today || start === tomorrow) return 'PICKUP';
    return start > tomorrow && now.getTime() - b.createdAt.getTime() < CONFIRM_DAYS * DAY ? 'CONFIRM' : null;
  }
  if (b.status === 'ACTIVE' || b.status === 'OVERDUE') {
    if (end < today) return end >= back(LATE_DAYS) ? 'LATE' : null;
    return end === today || end === tomorrow ? 'RETURN' : null;
  }
  return b.status === 'COMPLETED' && end <= today && end >= back(THANKS_DAYS) ? 'THANKS' : null;
}

/** The WhatsApp messages of the day. CarHub writes them; a person of the agency presses "send" in their own WhatsApp. */
@Injectable()
export class ClientMessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: ClientAccountsService,
  ) {}

  async today(agencyId: string, now = new Date()) {
    const from = (days: number) => new Date(now.getTime() - days * DAY);
    const [agency, rentals] = await Promise.all([
      this.prisma.agency.findUnique({ where: { id: agencyId }, select: { name: true, emailLanguage: true } }),
      this.prisma.booking.findMany({
        where: {
          agencyId,
          OR: [
            { status: 'APPROVED', startDate: { gte: from(1), lt: from(-2) } },
            { status: 'APPROVED', startDate: { gte: now }, createdAt: { gte: from(CONFIRM_DAYS) } },
            { status: { in: ['ACTIVE', 'OVERDUE'] }, endDate: { gte: from(LATE_DAYS + 1), lt: from(-2) } },
            { status: 'COMPLETED', endDate: { gte: from(THANKS_DAYS + 1), lte: now } },
          ],
        },
        select: {
          id: true, status: true, startDate: true, endDate: true, createdAt: true, givePlace: true, giveTime: true, backPlace: true, backTime: true,
          car: { select: { brand: true, model: true, licensePlate: true } },
          customer: { select: { id: true, firstName: true, lastName: true, phone: true, status: true, user: { select: { isVerified: true } } } },
          clientMessages: { select: { kind: true, sentAt: true } },
        },
        orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
        take: 300,
      }),
    ]);
    const today = dayKey(now);
    return rentals
      .flatMap((b) => {
        const kind = kindFor(b, now);
        const phone = whatsappNumber(b.customer.phone);
        // Somebody on the blacklist gets no kind word by accident, only the question where the car is.
        if (!kind || !phone || (b.customer.status === 'BLACKLISTED' && kind !== 'LATE' && kind !== 'RETURN')) return [];
        const leaving = kind === 'PICKUP';
        const facts = {
          firstName: b.customer.firstName,
          agency: agency?.name ?? '',
          car: `${b.car.brand} ${b.car.model}`,
          from: b.startDate,
          to: b.endDate,
          today: (leaving ? b.startDate : b.endDate).toISOString().slice(0, 10) === today,
          time: leaving ? b.giveTime : b.backTime,
          place: leaving ? b.givePlace : b.backPlace,
          // The first message brings the page of the client: their rental, the contract, more days.
          page: kind === 'CONFIRM' && !b.customer.user?.isVerified ? this.accounts.linkFor(b.customer) : null,
        };
        const texts = Object.fromEntries((['fr', 'ar', 'en'] as const).map((l) => [l, messageText(kind, l, facts)])) as Record<MessageLocale, string>;
        return [{
          bookingId: b.id,
          kind,
          client: `${b.customer.firstName} ${b.customer.lastName}`.trim(),
          car: facts.car,
          plate: b.car.licensePlate,
          phone,
          locale: localeFor(phone, agency?.emailLanguage),
          texts,
          sentAt: b.clientMessages.find((m) => m.kind === kind)?.sentAt ?? null,
        }];
      })
      .sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  }

  async count(agencyId: string) {
    return { count: (await this.today(agencyId)).filter((m) => !m.sentAt).length };
  }

  /** The person opened the message in WhatsApp. `sent: false` puts it back on the list. */
  async mark(agencyId: string, userId: string, bookingId: string, kind: MessageKind, sent: boolean) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, agencyId }, select: { id: true } });
    if (!booking) throw new NotFoundException('Booking not found');
    if (!sent) {
      await this.prisma.clientMessage.deleteMany({ where: { bookingId, kind, agencyId } });
      return { sentAt: null };
    }
    const row = await this.prisma.clientMessage.upsert({
      where: { bookingId_kind: { bookingId, kind } },
      create: { bookingId, kind, agencyId, sentById: userId },
      update: {},
    });
    return { sentAt: row.sentAt };
  }
}
