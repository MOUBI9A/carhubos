import { Injectable, Logger, Optional } from '@nestjs/common';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { PrismaService } from '../prisma/prisma.service';

/** Context threaded from the trigger site into a dispatched action. */
export interface AutomationContext {
  /** Short subject appended to a generated task title (e.g. a licence plate). */
  subject?: string;
  /** Body for a generated task. */
  detail?: string;
  /**
   * A check that runs again and again (papers, late cars) must not repeat itself:
   * within this many days the same task or message is written once, even if the
   * team already finished it.
   */
  onceInDays?: number;
}

const DAY_MS = 86_400_000;

/**
 * Actions the engine runs: a task for the team, or a message in the owner's own
 * bell. Both stay inside CarHub. SEND_WHATSAPP_NUDGE / SEND_EMAIL (live external
 * sends) and GENERATE_INVOICE / HARD_LOCK_ASSET (money and car state) need their
 * own safety review, so a rule that references them is logged as "deferred",
 * never silently dropped and never run.
 */
const AUTO_DISPATCHED_ACTIONS = new Set<string>(['CREATE_MAINTENANCE_TASK', 'NOTIFY_OWNER']);

/**
 * Executes user-defined AutomationRule rows when a trigger fires. Mirrors
 * webhooks.trigger's contract — load the agency's active rules for the trigger,
 * dispatch each action, and NEVER throw into the caller: a failing rule is
 * logged and the rest continue, so automation can never break the flow that
 * fired it.
 *
 * Depends only on PrismaService (a leaf), so it can be injected anywhere —
 * including request-path services later (e.g. bookings for BOOKING_CREATED) —
 * with no circular-dependency risk.
 */
@Injectable()
export class AutomationEngine {
  private readonly logger = new Logger(AutomationEngine.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly push?: PushService,
  ) {}

  /**
   * Evaluate one agency's active rules for `trigger` and dispatch their actions.
   * Tenant-scoped (agencyId is in the WHERE). Returns per-run counts so callers
   * and tests can assert what happened.
   *
   * The ENTIRE method is exception-safe, not just the per-rule dispatch loop:
   * callers on the request path (bookings.service.ts's create(), which awaits
   * this synchronously right after the booking/invoice/payment are already
   * committed) must never see this throw. A DB hiccup while loading rules used
   * to propagate out of runTrigger and turn an already-successful booking
   * creation into a 500 to the client — same failure shape as a bad rule, just
   * one step earlier, so it gets the same treatment: log and return a safe,
   * zeroed result rather than reject.
   */
  async runTrigger(
    agencyId: string,
    trigger: string,
    context: AutomationContext = {},
  ): Promise<{ matched: number; dispatched: number; deferred: number }> {
    let rules: Array<{ name: string; action: string }>;
    try {
      rules = await this.prisma.automationRule.findMany({
        where: { agencyId, trigger, isActive: true },
      });
    } catch (err) {
      this.logger.error(
        `Failed to load automation rules for ${trigger}: ${(err as Error).message}`,
      );
      return { matched: 0, dispatched: 0, deferred: 0 };
    }

    let dispatched = 0;
    let deferred = 0;

    for (const rule of rules) {
      try {
        if (AUTO_DISPATCHED_ACTIONS.has(rule.action)) {
          await this.dispatch(agencyId, rule, context);
          dispatched++;
        } else {
          this.logger.log(
            `Rule "${rule.name}" (${trigger} -> ${rule.action}) matched but ` +
              `${rule.action} is not auto-dispatched yet — deferred (no side effect).`,
          );
          deferred++;
        }
      } catch (err) {
        // One bad rule (or a transient DB error) must never break the caller's
        // flow — mirror webhooks.trigger: log and carry on.
        this.logger.error(
          `Automation rule "${rule.name}" failed: ${(err as Error).message}`,
        );
      }
    }

    return { matched: rules.length, dispatched, deferred };
  }

  private async dispatch(
    agencyId: string,
    rule: { name: string; action: string },
    context: AutomationContext,
  ): Promise<void> {
    switch (rule.action) {
      case 'CREATE_MAINTENANCE_TASK':
        await this.createTaskOnce(agencyId, rule, context);
        return;
      case 'NOTIFY_OWNER':
        await this.notifyOwnerOnce(agencyId, rule, context);
        return;
      default:
        // Unreachable while AUTO_DISPATCHED_ACTIONS gates entry — guards a future
        // edit that adds an action to the set without a handler.
        this.logger.warn(`No dispatcher implemented for action ${rule.action}`);
    }
  }

  /**
   * Create a task for the rule, de-duplicated: if an open (PENDING/IN_PROGRESS)
   * task with the same title already exists for this agency, skip it — so a
   * daily/hourly cron re-firing the same rule doesn't stack identical tasks.
   */
  private async createTaskOnce(
    agencyId: string,
    rule: { name: string },
    context: AutomationContext,
  ): Promise<void> {
    const title = this.titleFor(rule, context);

    const existing = await this.prisma.task.findFirst({
      where: {
        agencyId,
        title,
        OR: [
          { status: { in: ['PENDING', 'IN_PROGRESS'] } },
          ...(context.onceInDays ? [{ createdAt: { gte: since(context.onceInDays) } }] : []),
        ],
      },
      select: { id: true },
    });
    if (existing) {
      return;
    }

    await this.prisma.task.create({
      data: {
        title,
        description: context.detail ?? null,
        priority: 'MEDIUM',
        status: 'PENDING',
        agencyId,
      },
    });
  }

  /** A message in the bell of each owner of the agency, written once. */
  private async notifyOwnerOnce(
    agencyId: string,
    rule: { name: string },
    context: AutomationContext,
  ): Promise<void> {
    const title = this.titleFor(rule, context);
    const owners = await this.prisma.user.findMany({
      where: { agencyId, role: 'OWNER' },
      select: { id: true },
    });
    for (const owner of owners) {
      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: owner.id,
          title,
          OR: [
            { read: false },
            ...(context.onceInDays ? [{ createdAt: { gte: since(context.onceInDays) } }] : []),
          ],
        },
        select: { id: true },
      });
      if (existing) continue;
      await tell(this.prisma, this.push, [owner.id], { type: 'AUTOMATION', title, body: context.detail ?? null });
    }
  }

  private titleFor(rule: { name: string }, context: AutomationContext): string {
    return `${rule.name}${context.subject ? ` — ${context.subject}` : ''}`;
  }
}

function since(days: number): Date {
  return new Date(Date.now() - days * DAY_MS);
}
