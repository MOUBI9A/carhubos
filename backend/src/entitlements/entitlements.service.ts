import { ForbiddenException, Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { effective } from '../billing/period';
import { PlatformSettingsService } from '../billing/settings.service';
import {
  DEFAULT_PLAN_KEY,
  FREE_PLAN_KEY,
  OPERATING_STATUSES,
  planHasFeature,
  type PlatformFeature,
  type SubscriptionStatus,
} from '../common/plans';
import { PrismaService } from '../prisma/prisma.service';

export interface Limits {
  maxCars: number | null; // null = unlimited
  maxStaff: number | null;
  maxBookingsPerMonth: number | null;
  maxEmails: number | null;
  maxWhatsapp: number | null;
  maxAi: number | null;
  maxStorageMb: number | null;
}

export interface Entitlements {
  agencyId: string;
  planKey: string;
  planName: string;
  priceMonthly: number;
  status: SubscriptionStatus;
  operating: boolean; // may the tenant keep using the product?
  trialEndsAt: Date | null;
  /** Last day of the trial or of the paid time (with the extra week when the payment is late). */
  endsAt: Date | null;
  cancelAtEnd: boolean;
  limits: Limits;
  features: string[]; // includes '*' on BETA
}

const NO_LIMITS: Limits = { maxCars: null, maxStaff: null, maxBookingsPerMonth: null, maxEmails: null, maxWhatsapp: null, maxAi: null, maxStorageMb: null };

/** What costs CarHub money each time, counted by month. */
export type Metered = 'emails' | 'whatsapp' | 'ai';
const LIMIT_OF: Record<Metered, keyof Limits> = { emails: 'maxEmails', whatsapp: 'maxWhatsapp', ai: 'maxAi' };
export const monthKey = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit' }).format(now).slice(0, 7);

/**
 * The entitlements engine (Phase 11) — the single place the app asks "what is
 * this agency allowed to do?". Reads the agency's Subscription + Plan.
 *
 * Fail-open by design: an agency with no subscription row is treated as BETA —
 * unlimited, all features, operating — so missing billing data never bricks a
 * tenant.
 */
@Injectable()
export class EntitlementsService {
  private readonly logger = new Logger(EntitlementsService.name);
  private storage = new Map<string, { at: number; bytes: number }>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly settings?: PlatformSettingsService,
  ) {}

  private betaFallback(agencyId: string): Entitlements {
    return {
      agencyId,
      planKey: DEFAULT_PLAN_KEY,
      planName: 'Beta',
      priceMonthly: 0,
      status: 'ACTIVE',
      operating: true,
      trialEndsAt: null,
      endsAt: null,
      cancelAtEnd: false,
      limits: NO_LIMITS,
      features: ['*'],
    };
  }

  async getEntitlements(agencyId: string): Promise<Entitlements> {
    if (!agencyId) return this.betaFallback(agencyId);

    const sub = await this.prisma.subscription.findUnique({
      where: { agencyId },
      include: { plan: true },
    });
    if (!sub || !sub.plan) return this.betaFallback(agencyId);

    const salesOpen = (await this.settings?.get())?.salesOpen ?? false;
    const now = effective({ planKey: sub.plan.key, status: sub.status, trialEndsAt: sub.trialEndsAt, currentPeriodEnd: sub.currentPeriodEnd ?? null, cancelAtEnd: sub.cancelAtEnd }, salesOpen);
    // The trial or the paid time is over: the free plan, whatever the row still says.
    const plan = now.planKey === sub.plan.key ? sub.plan : ((await this.prisma.plan.findUnique({ where: { key: FREE_PLAN_KEY } })) ?? sub.plan);
    return {
      agencyId,
      planKey: plan.key,
      planName: plan.name,
      priceMonthly: Number(plan.priceMonthly),
      status: now.status,
      operating: OPERATING_STATUSES.includes(now.status),
      trialEndsAt: now.status === 'TRIAL' ? sub.trialEndsAt : null,
      endsAt: now.endsAt ?? null,
      cancelAtEnd: !!sub.cancelAtEnd,
      limits: {
        maxCars: plan.maxCars,
        maxStaff: plan.maxStaff,
        maxBookingsPerMonth: plan.maxBookingsPerMonth,
        maxEmails: plan.maxEmails ?? null,
        maxWhatsapp: plan.maxWhatsapp ?? null,
        maxAi: plan.maxAi ?? null,
        maxStorageMb: plan.maxStorageMb ?? null,
      },
      features: plan.features,
    };
  }

  async hasFeature(agencyId: string, feature: PlatformFeature): Promise<boolean> {
    const ent = await this.getEntitlements(agencyId);
    return planHasFeature(ent.features, feature);
  }

  /** Stops with a message that opens the plans on the screen. */
  async assertFeature(agencyId: string, feature: PlatformFeature): Promise<void> {
    const ent = await this.getEntitlements(agencyId);
    if (planHasFeature(ent.features, feature)) return;
    throw new ForbiddenException({ message: 'This is not in your plan.', code: 'PLAN_FEATURE', feature, planKey: ent.planKey });
  }

  /** Current usage counts (bookings scoped to the current calendar month). */
  async getUsage(agencyId: string) {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [cars, staff, bookingsThisMonth] = await Promise.all([
      this.prisma.car.count({ where: { agencyId } }),
      this.prisma.agencyMembership.count({ where: { agencyId } }),
      this.prisma.booking.count({
        where: { agencyId, createdAt: { gte: startOfMonth } },
      }),
    ]);
    return { cars, staff, bookingsThisMonth };
  }

  /** The numbers above, and what is counted by month or by size. For the page with the plan. */
  async getFullUsage(agencyId: string) {
    const [base, month, bytes] = await Promise.all([
      this.getUsage(agencyId),
      this.prisma.usageMonth.findUnique({ where: { agencyId_month: { agencyId, month: monthKey() } } }),
      this.storageBytes(agencyId),
    ]);
    return { ...base, emails: month?.emails ?? 0, whatsapp: month?.whatsapp ?? 0, ai: month?.ai ?? 0, storageMb: Math.round(bytes / 1_000_000) };
  }

  /**
   * One email, one WhatsApp message or one AI check leaves. `false` = the month is used up, do not send.
   * The count and the limit are one question to the database, so two servers never pass it together.
   * When the count itself fails, the message goes: a client who waits is worse than one email too many.
   */
  async take(agencyId: string, what: Metered): Promise<boolean> {
    try {
      const { limits } = await this.getEntitlements(agencyId);
      const limit = limits[LIMIT_OF[what]];
      if (limit === 0) return false;
      const month = monthKey();
      const column = Prisma.raw(`"${what}"`);
      const rows = await this.prisma.$queryRaw<{ n: number }[]>`
        INSERT INTO "UsageMonth" ("agencyId", "month", ${column}) VALUES (${agencyId}, ${month}, 1)
        ON CONFLICT ("agencyId", "month") DO UPDATE SET ${column} = "UsageMonth".${column} + 1
        WHERE ${limit}::int IS NULL OR "UsageMonth".${column} < ${limit}::int
        RETURNING ${column} AS n`;
      return rows.length > 0;
    } catch (err) {
      this.logger.error(`Could not count ${what} of ${agencyId}: ${(err as Error).message}`);
      return true;
    }
  }

  /** Photos, videos and papers of an agency. All its files start with its own number. */
  async storageBytes(agencyId: string): Promise<number> {
    const kept = this.storage.get(agencyId);
    if (kept && Date.now() - kept.at < 60_000) return kept.bytes;
    let bytes = 0;
    try {
      const rows = await this.prisma.$queryRaw<{ n: bigint | null }[]>`
        SELECT sum((metadata->>'size')::bigint) AS n FROM storage.objects WHERE name LIKE ${`${agencyId}/%`} AND bucket_id <> 'backups'`;
      bytes = Number(rows[0]?.n ?? 0);
    } catch {
      // Not every database has the files next to it; then only the papers are counted.
      const papers = await this.prisma.vaultFile.aggregate({ _sum: { sizeBytes: true }, where: { agencyId } });
      bytes = papers._sum.sizeBytes ?? 0;
    }
    if (this.storage.size > 500) this.storage.clear();
    this.storage.set(agencyId, { at: Date.now(), bytes });
    return bytes;
  }

  /** Before a photo, a video or a paper is saved. */
  async assertSpace(agencyId: string, size: number): Promise<void> {
    const ent = await this.getEntitlements(agencyId);
    const limit = ent.limits.maxStorageMb;
    if (limit === null) return;
    const used = await this.storageBytes(agencyId);
    if (used + size > limit * 1_000_000) {
      throw new ForbiddenException({ message: 'The space of your plan is full.', code: 'PLAN_LIMIT_REACHED', resource: 'storage', limit, current: Math.round(used / 1_000_000), planKey: ent.planKey });
    }
    const kept = this.storage.get(agencyId);
    if (kept) kept.bytes += size;
  }

  /**
   * Enforce a create-limit before adding a resource. Unlimited (null) never
   * blocks. Throws 403 with an upgrade-prompt payload when at/over the limit.
   * `additional` = how many the caller is about to add (default 1).
   */
  async assertWithinLimit(
    agencyId: string,
    resource: 'cars' | 'staff' | 'bookings',
    additional = 1,
  ): Promise<void> {
    const ent = await this.getEntitlements(agencyId);
    const limit =
      resource === 'cars'
        ? ent.limits.maxCars
        : resource === 'staff'
          ? ent.limits.maxStaff
          : ent.limits.maxBookingsPerMonth;
    if (limit === null || limit === undefined) return; // unlimited plan

    const usage = await this.getUsage(agencyId);
    const current =
      resource === 'cars'
        ? usage.cars
        : resource === 'staff'
          ? usage.staff
          : usage.bookingsThisMonth;

    if (current + additional > limit) {
      throw new ForbiddenException({
        message: 'The limit of your plan is reached.',
        code: 'PLAN_LIMIT_REACHED',
        resource,
        limit,
        current,
        planKey: ent.planKey,
      });
    }
  }

  /**
   * Dunning gate: block business actions when the subscription is SUSPENDED or
   * CANCELED (TRIAL/ACTIVE/PAST_DUE keep operating — PAST_DUE is a grace window).
   */
  async assertOperating(agencyId: string): Promise<void> {
    const ent = await this.getEntitlements(agencyId);
    if (!ent.operating) {
      throw new ForbiddenException({
        message:
          'Your agency is paused.',
        code: 'SUBSCRIPTION_SUSPENDED',
        status: ent.status,
      });
    }
  }
}
