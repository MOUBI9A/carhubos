import { CareService } from '../care/care.service';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { RemindersService } from '../reminders/reminders.service';
import { Cron, CronExpression } from '@nestjs/schedule';
import { soon } from '../billing/soon';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { PrismaService } from '../prisma/prisma.service';
import { TwilioService } from '../integrations/twilio/twilio.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TrustService } from '../trust/trust.service';
import { AutomationEngine } from './automation-engine.service';
import { DemoService } from './demo.service';
import { dayKey } from '../analytics/day';
import {
  CreateAutomationDto,
  UpdateAutomationDto,
} from './dto/automations.dto';

/** How the papers are called in a task the team reads. */
const PAPER_NAME: Record<string, string> = {
  INSURANCE: 'insurance',
  TECHNICAL_INSPECTION: 'technical inspection',
  VISITE_TECHNIQUE: 'technical inspection',
  VIGNETTE: 'road tax',
  CARTE_GRISE: 'registration card',
};

/** The hosting puts a quiet server to sleep, so timers alone can miss a check. */
const CATCH_UP_EVERY_MS = 10 * 60_000;

@Injectable()
export class AutomationsService {
  private readonly logger = new Logger(AutomationsService.name);

  constructor(
    private prisma: PrismaService,
    private twilio: TwilioService,
    private notifications: NotificationsService,
    private trust: TrustService,
    private engine: AutomationEngine,
    // Optional so the unit specs that build this by hand keep compiling.
    private reminders?: RemindersService,
    private entitlements?: EntitlementsService,
    private demo?: DemoService,
    private care?: CareService,
  ) {}

  /** One WhatsApp message by itself: only while the plan of the agency has some left. */
  private async whatsapp(agencyId: string, to: string, text: string) {
    // Nothing is counted while WhatsApp is not connected: nothing leaves then.
    if (!soon().whatsapp && this.entitlements && !(await this.entitlements.take(agencyId, 'whatsapp'))) return;
    await this.twilio.sendWhatsAppMessage(to, text);
  }

  private readonly lastCatchUp = new Map<string, number>();

  /**
   * Runs the "always on" checks for one agency when somebody of the team opens
   * CarHub, at most once every ten minutes. The timers below do the same for all
   * agencies, but only while the server is awake. Never throws: a page must open
   * even when a check fails.
   */
  async catchUp(agencyId: string | null | undefined): Promise<void> {
    if (!agencyId) return;
    const last = this.lastCatchUp.get(agencyId) ?? 0;
    if (Date.now() - last < CATCH_UP_EVERY_MS) return;
    this.lastCatchUp.set(agencyId, Date.now());
    try {
      await this.handleOverdueReturns(agencyId);
      await this.handleDocumentExpiryChecks(agencyId);
    } catch (err) {
      this.logger.error(`Catch-up for agency ${agencyId} failed: ${(err as Error).message}`);
    }
    // Emails can be slow; the page does not wait for them.
    void this.reminders?.run(agencyId);
    void this.care?.run(agencyId);
  }

  private lastDaily = 0;

  /**
   * Everything that must happen once a day even when nobody opens CarHub. Called
   * every morning by the hosting timer, which also wakes the server up. Calling it
   * again does no harm: every task and every email is made once.
   */
  async daily(): Promise<{ ran: boolean; papers: number; returns: number; care?: number }> {
    if (Date.now() - this.lastDaily < CATCH_UP_EVERY_MS) return { ran: false, papers: 0, returns: 0 };
    this.lastDaily = Date.now();
    await this.handleOverdueReturns();
    await this.handleDocumentExpiryChecks();
    await this.handleBlacklistExpiry();
    const sent = (await this.reminders?.run()) ?? { papers: 0, returns: 0 };
    const care = (await this.care?.run()) ?? { planned: 0, sent: 0 };
    return { ran: true, ...sent, care: care.sent };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async runReminders() {
    await this.reminders?.run();
    await this.care?.run();
  }

  // ── Agency-configurable rules (CRUD) ──────────────────────────────────────
  // Every query is scoped by the caller's agencyId (from the JWT, never the
  // body); a cross-tenant id makes updateMany/deleteMany affect 0 rows → 404
  // (CLAUDE.md §5.1). The checks below run these rows through AutomationEngine.

  async findAll(agencyId: string) {
    return this.prisma.automationRule.findMany({
      where: { agencyId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(agencyId: string, dto: CreateAutomationDto) {
    return this.prisma.automationRule.create({
      data: {
        agencyId,
        name: dto.name,
        trigger: dto.trigger,
        action: dto.action,
        config: dto.config ?? '{}',
        isActive: dto.isActive ?? true,
      },
    });
  }

  async update(agencyId: string, id: string, dto: UpdateAutomationDto) {
    // Ownership guard: updateMany scopes the write so a cross-tenant id no-ops
    // (count 0 → 404), never mutating another tenant's rule.
    const result = await this.prisma.automationRule.updateMany({
      where: { id, agencyId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.trigger !== undefined ? { trigger: dto.trigger } : {}),
        ...(dto.action !== undefined ? { action: dto.action } : {}),
        ...(dto.config !== undefined ? { config: dto.config } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    if (result.count === 0) {
      throw new NotFoundException('Automation rule not found');
    }
    return this.prisma.automationRule.findFirst({ where: { id, agencyId } });
  }

  async remove(agencyId: string, id: string) {
    const result = await this.prisma.automationRule.deleteMany({
      where: { id, agencyId },
    });
    if (result.count === 0) {
      throw new NotFoundException('Automation rule not found');
    }
    return { id, deleted: true };
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  runDocumentExpiryChecks() {
    return this.handleDocumentExpiryChecks();
  }

  async handleDocumentExpiryChecks(agencyId?: string) {
    this.logger.log('Running automated document expiry checks...');

    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);

    const expiringSoon = await this.prisma.carDocument.findMany({
      where: {
        expiryDate: { lte: nextWeek },
        // Papers flagged EXPIRING_SOON (30 days before) still need this reminder.
        status: { in: ['VALID', 'EXPIRING_SOON'] },
        ...(agencyId ? { car: { agencyId } } : {}),
      },
      include: { car: { include: { agency: true } } },
    });

    for (const doc of expiringSoon) {
      this.logger.warn(
        `Document ${doc.type} for car ${doc.car.licensePlate} is expiring soon!`,
      );

      // 1. Create an automated task for employees, once per paper and per car.
      const paper = PAPER_NAME[doc.type] ?? doc.type.toLowerCase().replace(/_/g, ' ');
      const day = doc.expiryDate.toISOString().slice(0, 10);
      const title = `Renew the ${paper} — ${doc.car.licensePlate}`;
      const existingTask = await this.prisma.task.findFirst({
        where: {
          agencyId: doc.car.agencyId,
          title,
          OR: [
            { status: { in: ['PENDING', 'IN_PROGRESS'] } },
            { createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } },
          ],
        },
        select: { id: true },
      });
      if (!existingTask) {
        await this.prisma.task.create({
          data: {
            title,
            description: `${doc.car.brand} ${doc.car.model} (${doc.car.licensePlate}) — ${day}`,
            priority: 'HIGH',
            status: 'PENDING',
            agencyId: doc.car.agencyId,
          },
        });
      }

      // 2. Fire this agency's DOCUMENT_EXPIRING_7D automation rules (persisted
      // user rules — tenant-scoped + dedup'd inside the engine; placed before the
      // phone-gated send below so it runs even for agencies with no WhatsApp).
      await this.engine.runTrigger(doc.car.agencyId, 'DOCUMENT_EXPIRING_7D', {
        subject: `${doc.car.brand} ${doc.car.model} (${doc.car.licensePlate}), ${paper}`,
        detail: day,
        onceInDays: 30,
      });

      // The message below goes out once, together with the new task.
      if (existingTask) continue;

      // 3. BP Pillar D: Send real WhatsApp nudge to the Agency Owner
      const daysLeft = Math.ceil((doc.expiryDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      const agencyPhone = doc.car.agency.businessPhone?.trim();
      if (!agencyPhone) {
        this.logger.warn(`Skipping WhatsApp alert for agency ${doc.car.agencyId}: no phone configured.`);
        continue;
      }
      
      const message = await this.notifications.getWhatsAppLink('GUARDIAN_ALERT', {
        carBrand: doc.car.brand,
        carModel: doc.car.model,
        plate: doc.car.licensePlate,
        docType: doc.type,
        daysLeft,
        phone: agencyPhone,
      });

      // Extract raw message from link (for real twilio send)
      const rawText = decodeURIComponent(message.split('text=')[1]);
      await this.whatsapp(doc.car.agencyId, agencyPhone, rawText);
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  runOverdueReturns() {
    return this.handleOverdueReturns();
  }

  async handleOverdueReturns(agencyId?: string) {
    // First: the rentals of an example agency are never late because the example got old.
    await this.demo?.fresh(agencyId);
    this.logger.log('Checking for overdue returns...');

    const now = new Date();

    const outPastEnd = await this.prisma.booking.findMany({
      where: {
        endDate: { lt: now },
        status: 'ACTIVE',
        ...(agencyId ? { agencyId } : {}),
      },
      include: { customer: true, car: true },
    });
    // The client has the whole last day to bring the car back.
    const today = dayKey(now);
    const overdueBookings = outPastEnd.filter((b) => dayKey(b.endDate) < today);

    for (const booking of overdueBookings) {
      const markedOverdue = await this.prisma.booking.updateMany({
        where: { id: booking.id, status: 'ACTIVE' },
        data: { status: 'OVERDUE' },
      });
      if (!markedOverdue.count) continue;

      this.logger.error(
        `Booking ${booking.id} is OVERDUE! Customer: ${booking.customer.firstName}`,
      );

      // 1. Create urgent task
      await this.prisma.task.create({
        data: {
          title: `Late car: call the client — ${booking.car.licensePlate}`,
          description: `${booking.customer.firstName} ${booking.customer.lastName}, ${booking.customer.phone} — ${booking.car.brand} ${booking.car.model}, ${booking.endDate.toISOString().slice(0, 10)}`,
          priority: 'URGENT',
          status: 'PENDING',
          agencyId: booking.agencyId,
        },
      });

      // Fire this agency's RETURN_OVERDUE_2H automation rules (before the send
      // below, so a throw in the WhatsApp path can't skip them).
      await this.engine.runTrigger(booking.agencyId, 'RETURN_OVERDUE_2H', {
        subject: `${booking.car.brand} ${booking.car.model} (${booking.car.licensePlate})`,
        detail: `${booking.customer.firstName} ${booking.customer.lastName}, ${booking.customer.phone}`,
      });

      // 2. Send real WhatsApp alert to the Customer
      const message = await this.notifications.getWhatsAppLink('OVERDUE_RETURN', {
        customerName: booking.customer.firstName,
        carModel: booking.car.model,
        plate: booking.car.licensePlate,
        endDate: booking.endDate.toLocaleDateString(),
        phone: booking.customer.phone,
      });

      const rawText = decodeURIComponent(message.split('text=')[1]);
      await this.whatsapp(booking.agencyId, booking.customer.phone, rawText);
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleBlacklistExpiry() {
    const result = await this.trust.expireBlacklistEntries();
    if (result.expired) this.logger.log(`Expired ${result.expired} blacklist entrie(s).`);
  }
}
