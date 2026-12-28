import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { PrismaService } from '../prisma/prisma.service';
import { ClientAccountsService } from '../client-accounts/client-accounts.service';
import { EmailService } from '../email/email.service';
import { toEmailLocale } from '../email/verification-email';
import { buildPageEmail, buildPaperEmail, buildReturnEmail, buildServiceEmail } from './reminder-emails';

const DAY_MS = 86_400_000;
/** Two messages per paper: one with time to act, one when it becomes urgent. */
const PAPER_STEPS = [14, 3];
/** A new agency with many old papers must not empty the daily email allowance. */
const MAX_EMAILS_PER_AGENCY_A_DAY = 15;
/** The oil change is announced this many kilometers before. */
export const SERVICE_SOON_KM = 500;

/** Bookings and papers are saved as plain days (midnight UTC); "today" is the day in Morocco. */
const dayNumber = (d: Date) => Math.floor(d.getTime() / DAY_MS);
const todayNumber = (now: Date) =>
  dayNumber(new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(now)));

/** Demo and example addresses do not exist; writing to them only hurts our domain. */
export function isRealAddress(email: string | null | undefined): email is string {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  const host = email.split('@')[1].toLowerCase();
  return !/(^|\.)(carhub\.os|example\.(com|net|org)|test|invalid|localhost|local)$/.test(host);
}

/** The emails CarHub sends by itself: papers to the owner, the return date to the client. */
@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
    @Optional() private readonly push?: PushService,
    @Optional() private readonly entitlements?: EntitlementsService,
    @Optional() private readonly accounts?: ClientAccountsService,
  ) {}

  /** One email of this agency. When the emails of its plan are used up, it waits for the next month. */
  private async write(agencyId: string, to: string, mail: { subject: string; html: string; text: string }) {
    if (this.entitlements && !(await this.entitlements.take(agencyId, 'emails'))) return { success: false, error: 'the emails of this month are used up' };
    return this.email.send(to, mail);
  }

  private get site() {
    return (this.config.get<string>('PUBLIC_APP_URL') || 'http://localhost:3002').replace(/\/$/, '');
  }

  /** Safe to call often: every message goes out once. Never throws. */
  async run(agencyId?: string): Promise<{ papers: number; returns: number; services: number; pages: number }> {
    const done = { papers: 0, returns: 0, services: 0, pages: 0 };
    try {
      done.papers = await this.papers(agencyId);
      done.returns = await this.returns(agencyId);
      done.services = await this.services(agencyId);
      done.pages = await this.pages(agencyId);
    } catch (err) {
      this.logger.error(`Reminders failed: ${(err as Error).message}`);
    }
    return done;
  }

  private async papers(agencyId?: string): Promise<number> {
    const now = new Date();
    const papers = await this.prisma.carDocument.findMany({
      where: {
        expiryDate: { gte: new Date(now.getTime() - DAY_MS), lte: new Date(now.getTime() + (PAPER_STEPS[0] + 1) * DAY_MS) },
        // Not the example agencies: their dates move every day, so the same email would come every day.
        car: { status: { not: 'OUT_OF_SERVICE' }, agency: { status: 'ACTIVE', deletedAt: null, isDemo: false }, ...(agencyId ? { agencyId } : {}) },
      },
      include: {
        car: {
          include: {
            agency: { include: { users: { where: { role: 'OWNER' }, orderBy: { createdAt: 'asc' }, take: 1 } } },
          },
        },
      },
      orderBy: { expiryDate: 'asc' },
      take: 500,
    });

    let sent = 0;
    for (const paper of papers) {
      const daysLeft = dayNumber(paper.expiryDate) - todayNumber(now);
      // The closest step that is reached: 14 days, then 3 days.
      const step = [...PAPER_STEPS].reverse().find((s) => daysLeft <= s);
      if (step === undefined) continue;
      const { car } = paper;
      const { agency } = car;
      const owner = agency.users[0];
      const to = owner?.email ?? agency.contactEmail;
      if (!isRealAddress(to)) continue;

      const mail = buildPaperEmail(
        {
          ownerName: owner?.name ?? '',
          car: `${car.brand} ${car.model}`,
          plate: car.licensePlate,
          type: paper.type,
          expiry: paper.expiryDate,
          daysLeft,
          insuranceUrl: agency.insuranceUrl,
          carhubUrl: `${this.site}/dashboard/fleet/${car.id}?tab=papers`,
        },
        toEmailLocale(agency.emailLanguage),
      );
      const key = `paper:${paper.id}:${paper.expiryDate.toISOString().slice(0, 10)}:${step}`;
      if (await this.once(key, agency.id, () => this.write(agency.id, to, mail))) sent++;
    }
    return sent;
  }

  /** The car drove enough: oil change, brakes… One bell and one email for each service. */
  private async services(agencyId?: string): Promise<number> {
    const cars = await this.prisma.car.findMany({
      where: {
        nextServiceKm: { gt: 0 },
        mileage: { gt: 0 },
        status: { not: 'OUT_OF_SERVICE' },
        agency: { status: 'ACTIVE', deletedAt: null },
        ...(agencyId ? { agencyId } : {}),
      },
      include: { agency: { include: { users: { where: { role: { in: ['OWNER', 'MANAGER'] } }, orderBy: { createdAt: 'asc' } } } } },
      take: 2000,
    });
    let sent = 0;
    for (const car of cars) {
      const left = (car.nextServiceKm ?? 0) - car.mileage;
      if (left > SERVICE_SOON_KM) continue;
      const { agency } = car;
      const owner = agency.users.find((u) => u.role === 'OWNER');
      const name = `${car.brand} ${car.model} (${car.licensePlate})`;
      const key = `service:${car.id}:${car.nextServiceKm}`;
      const done = await this.once(key, agency.id, async () => {
        await tell(this.prisma, this.push, agency.users.map((u) => u.id), {
          type: 'SERVICE_DUE',
          title: 'This car needs its service',
          body: `${name}, ${car.mileage} km`,
          relatedType: 'Car',
          relatedId: car.id,
        });
        const to = owner?.email ?? agency.contactEmail;
        if (!isRealAddress(to)) return { success: true };
        return this.write(
          agency.id,
          to,
          buildServiceEmail(
            { ownerName: owner?.name ?? '', car: `${car.brand} ${car.model}`, plate: car.licensePlate, km: car.mileage, at: car.nextServiceKm ?? 0, link: `${this.site}/dashboard/fleet/${car.id}` },
            toEmailLocale(agency.emailLanguage),
          ),
        );
      });
      if (done) sent++;
    }
    return sent;
  }

  /** A client the agency wrote down gets the link to their own page: one email in their life, for each agency. */
  private async pages(agencyId?: string): Promise<number> {
    if (!this.accounts) return 0;
    const rentals = await this.prisma.booking.findMany({
      where: {
        status: { in: ['APPROVED', 'ACTIVE'] },
        createdAt: { gt: new Date(Date.now() - 2 * DAY_MS) },
        // Asked from the website: the answer of the agency brought the link already.
        webRequest: null,
        customer: { userId: null, status: 'ACTIVE', email: { not: null } },
        agency: { status: 'ACTIVE', deletedAt: null, isDemo: false, remindClients: true },
        ...(agencyId ? { agencyId } : {}),
      },
      include: { car: true, customer: true, agency: true },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    let sent = 0;
    for (const { car, customer, agency, startDate, endDate } of rentals) {
      const to = customer.email;
      if (!isRealAddress(to) || !isRealAddress(agency.contactEmail)) continue;
      const link = this.accounts.linkFor(customer);
      const mail = buildPageEmail({ clientName: customer.firstName, agencyName: agency.name, car: `${car.brand} ${car.model}`, from: startDate, to: endDate, link }, toEmailLocale(agency.emailLanguage));
      if (await this.once(`page:${customer.id}`, agency.id, () => this.write(agency.id, to, mail))) sent++;
    }
    return sent;
  }

  private async returns(agencyId?: string): Promise<number> {
    const now = new Date();
    const rentals = await this.prisma.booking.findMany({
      where: {
        status: 'ACTIVE',
        startDate: { lt: now },
        endDate: { gt: now, lte: new Date(now.getTime() + 3 * DAY_MS) },
        agency: { status: 'ACTIVE', deletedAt: null, isDemo: false, remindClients: true },
        ...(agencyId ? { agencyId } : {}),
      },
      include: { car: true, customer: true, agency: true },
      take: 500,
    });

    let sent = 0;
    for (const rental of rentals) {
      const daysLeft = dayNumber(rental.endDate) - todayNumber(now);
      // A one-day rental needs no reminder on the day it starts.
      if (daysLeft < 1 || daysLeft > 2 || dayNumber(rental.startDate) === todayNumber(now)) continue;
      const { agency, customer, car } = rental;
      const to = customer.email;
      if (!isRealAddress(to) || !isRealAddress(agency.contactEmail)) continue;

      const mail = buildReturnEmail(
        {
          clientName: customer.firstName,
          agencyName: agency.name,
          agencyPhone: agency.businessPhone,
          car: `${car.brand} ${car.model}`,
          plate: car.licensePlate,
          end: rental.endDate,
          daysLeft,
          portalUrl: rental.renterId || customer.userId ? `${this.site}/portal/history` : (this.accounts?.linkFor(customer) ?? null),
          fallbackUrl: agency.subdomain ? `${this.site}/agency/${agency.subdomain}` : this.site,
        },
        toEmailLocale(agency.emailLanguage),
      );
      const key = `return:${rental.id}:${rental.endDate.toISOString().slice(0, 10)}`;
      if (await this.once(key, agency.id, () => this.write(agency.id, to, mail))) sent++;
    }
    return sent;
  }

  /** Claims the key first, so two servers never send the same message; gives it back if sending fails. */
  private async once(key: string, agencyId: string, send: () => Promise<{ success: boolean; error?: string }>): Promise<boolean> {
    if (await this.prisma.sentReminder.findUnique({ where: { key }, select: { key: true } })) return false;
    const today = await this.prisma.sentReminder.count({
      where: { agencyId, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
    });
    if (today >= MAX_EMAILS_PER_AGENCY_A_DAY) return false;
    const claimed = await this.prisma.sentReminder.createMany({ data: [{ key, agencyId }], skipDuplicates: true });
    if (!claimed.count) return false;
    let ok = false;
    try {
      const result = await send();
      ok = result.success;
      if (!ok) this.logger.warn(`Reminder ${key} was not sent: ${result.error ?? 'unknown reason'}`);
    } finally {
      if (!ok) await this.prisma.sentReminder.deleteMany({ where: { key } });
    }
    return ok;
  }
}
