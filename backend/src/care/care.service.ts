import { BadRequestException, ConflictException, GoneException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { dayKey } from '../analytics/day';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { localeFor } from '../client-messages/texts';
import { whatsappNumber } from '../common/whatsapp';
import { EmailService } from '../email/email.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { PrismaService } from '../prisma/prisma.service';
import { isRealAddress } from '../reminders/real-address';
import { BenefitsService } from './benefits.service';
import type { CampaignDto, CareSettingsDto, NoteDto } from './dto/care.dto';
import { birthdaysOn, daysOn, NEEDS_YES, plain, readCare, type CareSettings } from './rules';
import { offersKey, readOffersKey } from './stop-link';
import { careEmail, careWhatsapp, type CareFacts } from './texts';

const DAY = 86_400_000;
/** All agencies share the free emails of a day, and "confirm your email" must always find a place. */
const EMAILS_A_DAY = Number(process.env.CARE_EMAILS_A_DAY ?? 40);
const EMAILS_A_DAY_PER_AGENCY = 20;
const OFFERS_A_MONTH = 4;
const MAX_PEOPLE = 2000;
const LANGS = ['fr', 'ar', 'en'] as const;
/** When there is no room for all: the client who drives now comes first, an offer last. */
const ORDER = ['CHECK_IN', 'BIRTHDAY', 'SPECIAL_DAY', 'LEVEL', 'COME_BACK', 'OFFER'];
export const GROUPS = ['ALL', 'REGULAR', 'AWAY', 'NEW'] as const;

const date = (day: string) => new Date(`${day}T00:00:00.000Z`);
const plus = (day: string, days: number) => new Date(date(day).getTime() + days * DAY);

const CLIENT = { select: { id: true, firstName: true, lastName: true, phone: true, email: true, status: true, offersOk: true } } as const;
const AGENCY = { select: { id: true, name: true, emailLanguage: true, subdomain: true, siteOn: true, businessPhone: true, isDemo: true } } as const;
const ROW = { customer: CLIENT, agency: AGENCY, gift: { select: { percent: true, until: true } }, campaign: { select: { text: true, stoppedAt: true } } } as const;
type Row = Prisma.ClientContactGetPayload<{ include: typeof ROW }>;

/** The relation with a client between two rentals: wishes, offers, loyalty, and one history of every contact. */
@Injectable()
export class CareService {
  private readonly logger = new Logger(CareService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
    private readonly entitlements: EntitlementsService,
    private readonly benefits: BenefitsService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  private get site() {
    return (this.config.get<string>('PUBLIC_APP_URL') || 'http://localhost:3002').replace(/\/$/, '');
  }
  private stopLink = (customerId: string) => `${this.site}/offers/${offersKey(customerId)}`;

  // ── What the agency chose ─────────────────────────────────────────────────

  async settings(agencyId: string): Promise<CareSettings> {
    return readCare((await this.prisma.agency.findUnique({ where: { id: agencyId }, select: { care: true } }))?.care);
  }

  async save(agencyId: string, dto: CareSettingsDto, actorId: string): Promise<CareSettings> {
    const before = await this.settings(agencyId);
    const after = readCare({ ...before, ...dto, auto: { ...before.auto, ...dto.auto } });
    await this.prisma.agency.update({ where: { id: agencyId }, data: { care: after as unknown as Prisma.InputJsonValue } });
    await this.auditLogs.log(agencyId, actorId, 'CLIENT_CARE', 'AGENCY', agencyId, before, after);
    return after;
  }

  /** How many rentals each client finished, the years before CarHub included. */
  private rentalsOf(agencyId: string) {
    return this.prisma.$queryRaw<{ id: string; n: number }[]>`
      SELECT c."id", ((SELECT count(*) FROM "Booking" b WHERE b."customerId" = c."id" AND b."status" = 'COMPLETED')
                    + (SELECT count(*) FROM "OldRental" o WHERE o."customerId" = c."id"))::int AS n
      FROM "Customer" c WHERE c."agencyId" = ${agencyId} AND c."status" <> 'BLACKLISTED'`;
  }

  async overview(agencyId: string, now = new Date()) {
    const care = await this.settings(agencyId);
    const today = dayKey(now);
    const soon = [...Array(14)].flatMap((_, i) => birthdaysOn(plus(today, i).toISOString().slice(0, 10)));
    const month = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);
    const [counts, saidYes, away, birthdays, sent, waiting, discounts, campaigns] = await Promise.all([
      this.rentalsOf(agencyId),
      this.prisma.customer.count({ where: { agencyId, status: 'ACTIVE', offersOk: true } }),
      this.prisma.customer.count({ where: { ...this.group(agencyId, 'AWAY', care, now), offersOk: undefined } }),
      this.prisma.$queryRaw<{ id: string; name: string; md: string; yes: boolean | null }[]>`
        SELECT "id", trim("firstName" || ' ' || "lastName") AS name, to_char("birthDate", 'MM-DD') AS md, "offersOk" AS yes
        FROM "Customer" WHERE "agencyId" = ${agencyId} AND "status" <> 'BLACKLISTED' AND to_char("birthDate", 'MM-DD') IN (${Prisma.join(soon)}) LIMIT 100`,
      this.prisma.clientContact.groupBy({ by: ['channel'], where: { agencyId, state: 'DONE', doneAt: { gte: month } }, _count: { _all: true } }),
      this.prisma.clientContact.groupBy({ by: ['channel'], where: { agencyId, state: 'WAITING' }, _count: { _all: true } }),
      this.prisma.booking.count({ where: { agencyId, offPercent: { gt: 0 }, status: { not: 'CANCELLED' } } }),
      this.campaigns(agencyId),
    ]);
    const rented = counts.filter((c) => c.n > 0);
    const by = (rows: { channel: string; _count: { _all: number } }[], channel: string) => rows.find((r) => r.channel === channel)?._count._all ?? 0;
    return {
      settings: care,
      clients: counts.length,
      rented: rented.length,
      cameBack: rented.filter((c) => c.n > 1).length,
      saidYes,
      away,
      levels: care.levels.map((l, i) => rented.filter((c) => c.n >= l.rentals && (!care.levels[i + 1] || c.n < care.levels[i + 1].rentals)).length),
      birthdays: birthdays.sort((a, b) => soon.indexOf(a.md) - soon.indexOf(b.md)).slice(0, 8),
      sent: { email: by(sent, 'EMAIL'), whatsapp: by(sent, 'WHATSAPP'), call: by(sent, 'CALL') },
      waiting: { email: by(waiting, 'EMAIL'), whatsapp: by(waiting, 'WHATSAPP') },
      discounts,
      campaigns,
      emailsADay: Math.min(EMAILS_A_DAY, EMAILS_A_DAY_PER_AGENCY),
    };
  }

  // ── Every day by itself ───────────────────────────────────────────────────

  /** Safe to call often: every message is written one time. Never throws. */
  async run(agencyId?: string, now = new Date()): Promise<{ planned: number; sent: number }> {
    const done = { planned: 0, sent: 0 };
    try {
      const agencies = await this.prisma.agency.findMany({
        where: { status: 'ACTIVE', deletedAt: null, isDemo: false, care: { not: Prisma.AnyNull }, ...(agencyId ? { id: agencyId } : {}) },
        select: { id: true, care: true },
      });
      for (const a of agencies) done.planned += await this.plan(a.id, readCare(a.care), now);
      done.sent = await this.send(agencyId, now);
    } catch (err) {
      this.logger.error(`Client care stopped: ${(err as Error).message}`);
    }
    return done;
  }

  /** Who should hear from this agency today, and why. */
  async plan(agencyId: string, care: CareSettings, now: Date): Promise<number> {
    const today = dayKey(now);
    const friends = { agencyId, status: 'ACTIVE', offersOk: true } satisfies Prisma.CustomerWhereInput;
    const pick = { id: true, phone: true, email: true } as const;
    let n = 0;

    if (care.auto.CHECK_IN) {
      // The second or third day of a rental that still lasts: early enough to help.
      const out = await this.prisma.booking.findMany({
        where: { agencyId, status: 'ACTIVE', startDate: { gte: plus(today, -2), lt: date(today) }, endDate: { gte: plus(today, 2) }, customer: { status: 'ACTIVE' } },
        select: { id: true, startDate: true, endDate: true, customer: { select: pick } },
        take: MAX_PEOPLE,
      });
      const long = out.filter((b) => b.endDate.getTime() - b.startDate.getTime() >= 2.5 * DAY);
      n += await this.queue(agencyId, 'CHECK_IN', long.map((b) => ({ ...b.customer, key: `check:${b.id}`, bookingId: b.id })), plus(today, 2));
    }
    if (care.auto.BIRTHDAY) {
      const born = await this.prisma.$queryRaw<{ id: string; phone: string; email: string | null }[]>`
        SELECT "id", "phone", "email" FROM "Customer"
        WHERE "agencyId" = ${agencyId} AND "status" = 'ACTIVE' AND "offersOk" AND to_char("birthDate", 'MM-DD') IN (${Prisma.join(birthdaysOn(today))}) LIMIT ${MAX_PEOPLE}`;
      n += await this.queue(agencyId, 'BIRTHDAY', born.map((c) => ({ ...c, key: `birthday:${c.id}:${today.slice(0, 4)}` })), plus(today, 2), { percent: care.birthdayOff, until: plus(today, care.giftDays) });
    }
    if (care.auto.SPECIAL_DAY) {
      for (const special of daysOn(today, care)) {
        const all = await this.prisma.customer.findMany({ where: friends, select: pick, take: MAX_PEOPLE });
        n += await this.queue(agencyId, 'SPECIAL_DAY', all.map((c) => ({ ...c, key: `day:${special.key}:${today.slice(0, 4)}:${c.id}`, text: special.name ?? special.key })), plus(today, 2));
      }
    }
    if (care.auto.COME_BACK) {
      // One week is enough to catch everybody; older clients are for an offer that the agency writes.
      const from = plus(today, -care.comeBackDays - 7);
      const to = plus(today, -care.comeBackDays + 1);
      const gone = await this.prisma.customer.findMany({
        where: { ...friends, bookings: { some: { status: 'COMPLETED', endDate: { gte: from, lt: to } }, none: { status: { not: 'CANCELLED' }, endDate: { gte: to } } } },
        select: { ...pick, bookings: { where: { status: 'COMPLETED' }, orderBy: [{ endDate: 'desc' }, { id: 'asc' }], take: 1, select: { id: true } } },
        take: MAX_PEOPLE,
      });
      // One message for one absence: the last rental is the key, whatever the day or the month.
      n += await this.queue(agencyId, 'COME_BACK', gone.map(({ bookings, ...c }) => ({ ...c, key: `back:${bookings[0]?.id ?? c.id}` })), plus(today, 7), { percent: care.comeBackOff, until: plus(today, care.giftDays) });
    }
    if (care.auto.LEVEL && care.loyalty) {
      const back = await this.prisma.customer.findMany({ where: { ...friends, bookings: { some: { status: 'COMPLETED', updatedAt: { gte: new Date(now.getTime() - 3 * DAY) } } } }, select: { ...pick, _count: { select: { oldRentals: true, bookings: { where: { status: 'COMPLETED' } } } } }, take: MAX_PEOPLE });
      const up = back.flatMap(({ _count, ...c }) => {
        const level = care.levels.find((l) => l.rentals === _count.bookings + _count.oldRentals);
        return level ? [{ ...c, key: `level:${c.id}:${level.rentals}`, text: String(level.off) }] : [];
      });
      n += await this.queue(agencyId, 'LEVEL', up, plus(today, 7));
    }
    return n;
  }

  /** By email when the client has one, or on the list "Messages for clients" for WhatsApp. */
  private async queue(
    agencyId: string,
    kind: string,
    people: { id: string; phone: string; email: string | null; key: string; text?: string; bookingId?: string }[],
    ends: Date,
    gift?: { percent: number; until: Date; campaignId?: string; why?: string },
    campaignId?: string,
  ): Promise<number> {
    const reachable = people.flatMap((p) => (isRealAddress(p.email) ? [{ ...p, channel: 'EMAIL' }] : whatsappNumber(p.phone) ? [{ ...p, channel: 'WHATSAPP' }] : []));
    if (!reachable.length) return 0;
    const known = new Set((await this.prisma.clientContact.findMany({ where: { key: { in: reachable.map((p) => p.key) } }, select: { key: true } })).map((r) => r.key));
    const fresh = reachable.filter((p) => !known.has(p.key));
    if (!fresh.length) return 0;
    const gifts = new Map<string, string>();
    if (gift?.percent) {
      await this.prisma.clientGift.createMany({ data: fresh.map((p) => ({ agencyId, customerId: p.id, percent: gift.percent, until: gift.until, why: gift.why ?? kind, key: p.key, campaignId })), skipDuplicates: true });
      for (const g of await this.prisma.clientGift.findMany({ where: { key: { in: fresh.map((p) => p.key) } }, select: { id: true, key: true } })) if (g.key) gifts.set(g.key, g.id);
    }
    const { count } = await this.prisma.clientContact.createMany({
      data: fresh.map((p) => ({ agencyId, customerId: p.id, kind, channel: p.channel, state: 'WAITING', key: p.key, text: p.text ?? null, bookingId: p.bookingId ?? null, giftId: gifts.get(p.key) ?? null, campaignId: campaignId ?? null, ends })),
      skipDuplicates: true,
    });
    return count;
  }

  private async facts(rows: Row[]): Promise<Map<string, CareFacts>> {
    const ids = rows.flatMap((r) => (r.bookingId ? [r.bookingId] : []));
    const cars = new Map((ids.length ? await this.prisma.booking.findMany({ where: { id: { in: ids } }, select: { id: true, car: { select: { brand: true, model: true } } } }) : []).map((b) => [b.id, `${b.car.brand} ${b.car.model}`]));
    return new Map(rows.map((r) => [r.id, { kind: r.kind, firstName: r.customer.firstName, agency: r.agency.name, car: r.bookingId ? cars.get(r.bookingId) : null, text: r.campaign?.text ?? r.text, gift: r.gift, off: r.kind === 'LEVEL' ? Number(r.text) : undefined }]));
  }

  async send(agencyId: string | undefined, now: Date): Promise<number> {
    await this.prisma.clientContact.updateMany({ where: { state: 'WAITING', ends: { lt: now } }, data: { state: 'SKIPPED' } });
    // Nobody wants a wish at night.
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Casablanca' }).format(now));
    if (hour < 7 || hour >= 21) return 0;
    const sentToday = { channel: 'EMAIL', state: 'DONE', doneAt: { gte: new Date(now.getTime() - DAY) } };
    let room = EMAILS_A_DAY - (await this.prisma.clientContact.count({ where: sentToday }));
    if (room <= 0) return 0;
    const rows = await this.prisma.clientContact.findMany({ where: { state: 'WAITING', channel: 'EMAIL', agency: { status: 'ACTIVE', deletedAt: null, isDemo: false }, ...(agencyId ? { agencyId } : {}) }, include: ROW, orderBy: { createdAt: 'asc' }, take: 1000 });
    if (!rows.length) return 0;
    rows.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    const perAgency = new Map((await this.prisma.clientContact.groupBy({ by: ['agencyId'], where: sentToday, _count: { _all: true } })).map((g) => [g.agencyId, g._count._all]));
    // One wish or offer for one client in one day is enough; the second one waits for tomorrow.
    const heard = new Set((await this.prisma.clientContact.findMany({ where: { ...sentToday, kind: { not: 'CHECK_IN' }, customerId: { in: [...new Set(rows.map((r) => r.customerId))] } }, select: { customerId: true } })).map((r) => r.customerId));
    const facts = await this.facts(rows);
    let sent = 0;
    for (const r of rows) {
      if (room <= 0) break;
      const used = perAgency.get(r.agencyId) ?? 0;
      if (used >= EMAILS_A_DAY_PER_AGENCY || (NEEDS_YES(r.kind) && heard.has(r.customerId))) continue;
      const wants = !NEEDS_YES(r.kind) || r.customer.offersOk === true;
      if (!wants || r.customer.status !== 'ACTIVE' || r.campaign?.stoppedAt || !isRealAddress(r.customer.email)) {
        await this.prisma.clientContact.updateMany({ where: { id: r.id, state: 'WAITING' }, data: { state: 'SKIPPED' } });
        continue;
      }
      // Claimed first: two servers never send the same message.
      const claimed = await this.prisma.clientContact.updateMany({ where: { id: r.id, state: 'WAITING' }, data: { state: 'SENDING' } });
      if (!claimed.count) continue;
      let ok = false;
      try {
        if (await this.entitlements.take(r.agencyId, 'emails')) {
          const l = localeFor(whatsappNumber(r.customer.phone) ?? '212', r.agency.emailLanguage);
          const chat = whatsappNumber(r.agency.businessPhone);
          const page = r.agency.siteOn && r.agency.subdomain ? `${this.site}/agency/${r.agency.subdomain}` : null;
          const talk = r.kind === 'CHECK_IN' || !page ? chat : null;
          const stop = NEEDS_YES(r.kind) ? this.stopLink(r.customerId) : null;
          const mail = careEmail(facts.get(r.id) as CareFacts, l, { button: talk ? `https://wa.me/${talk}` : (page ?? this.site), whatsapp: !!talk, stop });
          ok = (await this.email.send(r.customer.email, { ...mail, ...(stop ? { stop } : {}) })).success;
        }
      } catch (err) {
        this.logger.warn(`Message ${r.id} was not sent: ${(err as Error).message}`);
      } finally {
        await this.prisma.clientContact.update({ where: { id: r.id }, data: ok ? { state: 'DONE', doneAt: new Date() } : { state: 'WAITING' } });
      }
      if (!ok) {
        // The mail server or the plan says no: try the others of today later.
        perAgency.set(r.agencyId, EMAILS_A_DAY_PER_AGENCY);
        continue;
      }
      perAgency.set(r.agencyId, used + 1);
      if (NEEDS_YES(r.kind)) heard.add(r.customerId);
      room--;
      sent++;
    }
    return sent;
  }

  // ── WhatsApp, sent by a person ────────────────────────────────────────────

  /** The same shape as the messages about rentals (client-messages), so one page shows both. */
  async waiting(agencyId: string, now = new Date()) {
    const rows = await this.prisma.clientContact.findMany({
      where: { agencyId, channel: 'WHATSAPP', key: { not: null }, OR: [{ state: 'WAITING', AND: { OR: [{ ends: null }, { ends: { gte: now } }] } }, { state: 'DONE', doneAt: { gte: new Date(now.getTime() - DAY) } }] },
      include: ROW,
      orderBy: { createdAt: 'asc' },
      take: 300,
    });
    const facts = await this.facts(rows);
    return rows.flatMap((r) => {
      const phone = whatsappNumber(r.customer.phone);
      if (!phone || r.customer.status !== 'ACTIVE' || r.campaign?.stoppedAt || (NEEDS_YES(r.kind) && r.customer.offersOk !== true)) return [];
      const f = facts.get(r.id) as CareFacts;
      const stop = NEEDS_YES(r.kind) ? this.stopLink(r.customerId) : null;
      return [{ careId: r.id, bookingId: r.bookingId ?? '', kind: r.kind, client: `${r.customer.firstName} ${r.customer.lastName}`.trim(), car: f.car ?? '', plate: '', phone, locale: localeFor(phone, r.agency.emailLanguage), texts: Object.fromEntries(LANGS.map((l) => [l, careWhatsapp(f, l, stop)])), sentAt: r.state === 'DONE' ? r.doneAt : null }];
    });
  }

  async mark(agencyId: string, id: string, sent: boolean, userId: string) {
    const { count } = await this.prisma.clientContact.updateMany({
      where: { id, agencyId, channel: 'WHATSAPP', key: { not: null }, state: { in: ['WAITING', 'DONE'] } },
      data: sent ? { state: 'DONE', doneAt: new Date(), byId: userId } : { state: 'WAITING', doneAt: null, byId: null },
    });
    if (!count) throw new NotFoundException('Message not found');
    return { sent };
  }

  // ── One client ────────────────────────────────────────────────────────────

  private async own(agencyId: string, customerId: string) {
    const c = await this.prisma.customer.findFirst({ where: { id: customerId, agencyId }, select: { id: true, birthDate: true, offersOk: true, offersAt: true, offersBy: true } });
    if (!c) throw new NotFoundException('Customer not found');
    return c;
  }

  async client(agencyId: string, customerId: string) {
    const c = await this.own(agencyId, customerId);
    const [benefit, contacts, messages] = await Promise.all([
      this.benefits.of(agencyId, customerId),
      this.prisma.clientContact.findMany({ where: { customerId, agencyId, state: { in: ['DONE', 'WAITING'] } }, orderBy: { createdAt: 'desc' }, take: 60, select: { id: true, kind: true, channel: true, state: true, text: true, doneAt: true, createdAt: true, byId: true, campaign: { select: { text: true } }, gift: { select: { percent: true } } } }),
      this.prisma.clientMessage.findMany({ where: { agencyId, booking: { customerId } }, orderBy: { sentAt: 'desc' }, take: 60, select: { bookingId: true, kind: true, sentAt: true, sentById: true } }),
    ]);
    const people = [...new Set([...contacts.map((x) => x.byId), ...messages.map((m) => m.sentById)].filter((x): x is string => !!x))];
    const names = new Map((people.length ? await this.prisma.user.findMany({ where: { id: { in: people } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name]));
    const history = [
      ...contacts.map(({ campaign, gift, byId, doneAt, createdAt, ...x }) => ({ ...x, text: x.kind === 'LEVEL' ? null : (campaign?.text ?? x.text), percent: gift?.percent ?? null, by: (byId && names.get(byId)) || null, at: doneAt ?? createdAt })),
      ...messages.map((m) => ({ id: `${m.bookingId}:${m.kind}`, kind: m.kind, channel: 'WHATSAPP', state: 'DONE', text: null, percent: null, by: (m.sentById && names.get(m.sentById)) || null, at: m.sentAt })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime());
    return { benefit, birthDate: c.birthDate, offersOk: c.offersOk, offersBy: c.offersBy, offersAt: c.offersAt, loyalty: (await this.settings(agencyId)).loyalty, history };
  }

  async note(agencyId: string, customerId: string, dto: NoteDto, userId: string) {
    await this.own(agencyId, customerId);
    const text = plainNote(dto.text);
    if (!text) throw new BadRequestException('Write a few words.');
    await this.prisma.clientContact.create({ data: { agencyId, customerId, kind: dto.kind, channel: dto.kind, text, byId: userId, doneAt: new Date() } });
    return { saved: true };
  }

  /** Only what a person wrote can be removed; a message that went out stays in the history. */
  async removeNote(agencyId: string, id: string) {
    const { count } = await this.prisma.clientContact.deleteMany({ where: { id, agencyId, kind: { in: ['NOTE', 'CALL'] } } });
    if (!count) throw new NotFoundException('Note not found');
    return { removed: true };
  }

  async give(agencyId: string, customerId: string, percent: number, days: number, userId: string) {
    await this.own(agencyId, customerId);
    const gift = await this.prisma.clientGift.create({ data: { agencyId, customerId, percent, why: 'HAND', until: plus(dayKey(new Date()), days), createdById: userId } });
    await this.auditLogs.log(agencyId, userId, 'CLIENT_GIFT', 'CUSTOMER', customerId, null, { percent, until: gift.until });
    return this.benefits.of(agencyId, customerId);
  }

  async takeBack(agencyId: string, customerId: string) {
    await this.prisma.clientGift.deleteMany({ where: { agencyId, customerId, bookingId: null } });
    return this.benefits.of(agencyId, customerId);
  }

  // ── Yes or no to wishes and offers ────────────────────────────────────────

  async answer(customerId: string, ok: boolean, by: 'CLIENT' | 'DESK') {
    await this.prisma.customer.update({ where: { id: customerId }, data: { offersOk: ok, offersAt: new Date(), offersBy: by } });
    // A no works at once, also for what is waiting already.
    if (!ok) await this.prisma.clientContact.updateMany({ where: { customerId, state: 'WAITING', kind: { not: 'CHECK_IN' } }, data: { state: 'SKIPPED' } });
    return { ok };
  }

  /** The team writes what the client said. A no that the client gave alone stays a no. */
  async desk(agencyId: string, customerId: string, ok: boolean) {
    const c = await this.own(agencyId, customerId);
    if (ok && c.offersOk === false && c.offersBy === 'CLIENT') throw new ConflictException({ code: 'CLIENT_SAID_NO', message: 'This client said no. Only the client can change it.' });
    return this.answer(customerId, ok, 'DESK');
  }

  async openLink(key: string) {
    const id = readOffersKey(key);
    const c = id ? await this.prisma.customer.findUnique({ where: { id }, select: { id: true, firstName: true, offersOk: true, agency: { select: { name: true, deletedAt: true } } } }) : null;
    if (!c || c.agency.deletedAt) throw new GoneException('This link does not work any more.');
    return { id: c.id, firstName: c.firstName, agency: c.agency.name, ok: c.offersOk === true };
  }

  async answerLink(key: string, ok: boolean) {
    const { id } = await this.openLink(key);
    return this.answer(id, ok, 'CLIENT');
  }

  // ── The page of the client ────────────────────────────────────────────────

  async forClient(userId: string) {
    const mine = await this.prisma.customer.findMany({ where: { userId, agency: { deletedAt: null } }, select: { id: true, agencyId: true, offersOk: true, agency: { select: { name: true, subdomain: true } } }, orderBy: { createdAt: 'asc' }, take: 30 });
    return Promise.all(mine.map(async (c) => {
      const b = await this.benefits.of(c.agencyId, c.id);
      return { customerId: c.id, agency: c.agency.name, slug: c.agency.subdomain, offersOk: c.offersOk === true, percent: b.percent, why: b.why, until: b.giftId ? (b.gift?.until ?? null) : null, next: b.next };
    }));
  }

  async clientSays(userId: string, customerId: string, ok: boolean) {
    const c = await this.prisma.customer.findFirst({ where: { id: customerId, userId }, select: { id: true } });
    if (!c) throw new NotFoundException('Customer not found');
    return this.answer(c.id, ok, 'CLIENT');
  }

  // ── Offers the agency writes ──────────────────────────────────────────────

  private group(agencyId: string, group: string, care: CareSettings, now: Date): Prisma.CustomerWhereInput {
    const base = { agencyId, status: 'ACTIVE', offersOk: true } satisfies Prisma.CustomerWhereInput;
    const live = { status: { not: 'CANCELLED' } };
    if (group === 'AWAY') return { ...base, bookings: { some: { status: 'COMPLETED' }, none: { ...live, endDate: { gte: plus(dayKey(now), -care.comeBackDays) } } } };
    return base;
  }

  private async people(agencyId: string, group: string, now: Date) {
    const care = await this.settings(agencyId);
    const all = await this.prisma.customer.findMany({ where: this.group(agencyId, group, care, now), select: { id: true, phone: true, email: true }, take: MAX_PEOPLE });
    if (group !== 'REGULAR' && group !== 'NEW') return all;
    const n = new Map((await this.rentalsOf(agencyId)).map((c) => [c.id, c.n]));
    return all.filter((c) => (group === 'NEW' ? n.get(c.id) === 1 : (n.get(c.id) ?? 0) >= 3));
  }

  /** How many people an offer would reach, before anybody presses "send". */
  async reach(agencyId: string, group: string, now = new Date()) {
    const people = await this.people(agencyId, group, now);
    const email = people.filter((p) => isRealAddress(p.email)).length;
    return { email, whatsapp: people.filter((p) => !isRealAddress(p.email) && whatsappNumber(p.phone)).length, days: Math.ceil(email / Math.min(EMAILS_A_DAY, EMAILS_A_DAY_PER_AGENCY)) };
  }

  async offer(agencyId: string, dto: CampaignDto, userId: string, now = new Date()) {
    const text = plain(dto.text, 400);
    if (text.length < 5) throw new BadRequestException({ code: 'NO_TEXT', message: 'Write the offer in a few words.' });
    if (await this.prisma.agency.count({ where: { id: agencyId, isDemo: true } })) throw new ConflictException({ code: 'EXAMPLE', message: 'An example agency sends nothing.' });
    // Too many offers and people say no for ever.
    if ((await this.prisma.campaign.count({ where: { agencyId, createdAt: { gte: new Date(now.getTime() - 30 * DAY) } } })) >= OFFERS_A_MONTH) throw new ConflictException({ code: 'TOO_MANY_OFFERS', message: 'Four offers in 30 days is the most. Too many messages make clients leave.' });
    const people = await this.people(agencyId, dto.group, now);
    if (!people.length) throw new ConflictException({ code: 'NOBODY', message: 'Nobody in this group said yes to offers.' });
    const today = dayKey(now);
    const until = plus(today, dto.days);
    const campaign = await this.prisma.campaign.create({ data: { agencyId, text, percent: dto.percent, until: dto.percent ? until : null, group: dto.group, createdById: userId } });
    await this.queue(agencyId, 'OFFER', people.map((p) => ({ ...p, key: `offer:${campaign.id}:${p.id}` })), dto.percent ? until : plus(today, 14), dto.percent ? { percent: dto.percent, until } : undefined, campaign.id);
    await this.auditLogs.log(agencyId, userId, 'CLIENT_OFFER', 'AGENCY', agencyId, null, { text, percent: dto.percent, group: dto.group });
    void this.send(agencyId, now).catch((err: Error) => this.logger.error(err.message));
    return this.campaigns(agencyId);
  }

  async stop(agencyId: string, id: string) {
    const { count } = await this.prisma.campaign.updateMany({ where: { id, agencyId, stoppedAt: null }, data: { stoppedAt: new Date() } });
    if (!count) throw new NotFoundException('Offer not found');
    await this.prisma.clientContact.updateMany({ where: { campaignId: id, state: 'WAITING' }, data: { state: 'SKIPPED' } });
    return this.campaigns(agencyId);
  }

  async campaigns(agencyId: string) {
    const rows = await this.prisma.campaign.findMany({ where: { agencyId }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, text: true, percent: true, until: true, group: true, stoppedAt: true, createdAt: true, _count: { select: { gifts: { where: { booking: { status: { not: 'CANCELLED' } } } } } } } });
    const states = rows.length ? await this.prisma.clientContact.groupBy({ by: ['campaignId', 'state'], where: { campaignId: { in: rows.map((r) => r.id) } }, _count: { _all: true } }) : [];
    const count = (id: string, state: string) => states.find((s) => s.campaignId === id && s.state === state)?._count._all ?? 0;
    return rows.map(({ _count, ...r }) => ({ ...r, sent: count(r.id, 'DONE'), waiting: count(r.id, 'WAITING'), rentals: _count.gifts }));
  }
}

/** A note stays inside the agency, so links and web addresses are welcome there. */
const plainNote = (text: string) => text.replace(/[<>]/g, ' ').replace(/[^\S\n]+/g, ' ').trim().slice(0, 1000);
