import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { FREE_PLAN_KEY, TRIAL_PLAN_KEY } from '../common/plans';
import { EmailService } from '../email/email.service';
import { renderEmail } from '../email/layout';
import { toEmailLocale } from '../email/verification-email';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { photoType } from '../media/public-photos.service';
import { PdfEngineService } from '../pdf-engine/pdf-engine.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { isRealAddress } from '../reminders/reminders.service';
import { VaultStorageService } from '../vault/vault-storage.service';
import { billingEmail, type BillingEmailData, type BillingEmailKind } from './billing-emails';
import { invoiceHtml, type Buyer, type Seller } from './invoice-html';
import { newReference, nextInvoiceNumber } from './number';
import { DAY_MS, GRACE_DAYS, paidUntil, priceFor } from './period';
import { canReceive, PlatformSettingsService } from './settings.service';
import { soon } from './soon';

/** An agency that was here during the beta gets a full month before it chooses. */
const FIRST_AGENCIES_DAYS = 30;
const PROOF_LIMIT = 5 * 1024 * 1024;
const OPEN = ['ISSUED', 'SENT'];

const BELL: Record<BillingEmailKind, string> = {
  ORDER: 'Your order is ready: send the money by bank transfer',
  PAID: 'We received your payment. Your plan is active',
  REFUSED: 'We did not find your payment. Look at your plan',
  RENEW: 'Your plan ends soon',
  LATE: 'Your plan has ended. One week is left to pay',
  FREE: 'Your agency is now on the free plan',
  TRIAL_SOON: 'Your free trial ends soon',
  OPENED: 'CarHub has plans now, and you have a free month',
};

/** What everybody may know about a plan. */
export const PLAN_FIELDS = {
  id: true, key: true, name: true, description: true, priceMonthly: true, currency: true, maxCars: true, maxStaff: true, maxBookingsPerMonth: true,
  maxEmails: true, maxWhatsapp: true, maxAi: true, maxStorageMb: true, features: true, sortOrder: true,
} satisfies Prisma.PlanSelect;

/** Paying CarHub by bank transfer: the agency orders and says "sent", the CarHub team says "it arrived". */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: PlatformSettingsService,
    private readonly entitlements: EntitlementsService,
    private readonly auditLogs: AuditLogsService,
    private readonly email: EmailService,
    private readonly push: PushService,
    private readonly files: VaultStorageService,
    private readonly pdf: PdfEngineService,
  ) {}

  private get site() {
    return (process.env.PUBLIC_APP_URL || 'http://localhost:3002').replace(/\/$/, '');
  }

  // ── The agency ─────────────────────────────────────────────────────────────

  /** Everything the page "Plan and billing" shows. */
  async mine(agencyId: string, demo = false) {
    const settings = await this.settings.get();
    const [plan, usage, plans, order, invoices] = await Promise.all([
      this.entitlements.getEntitlements(agencyId),
      this.entitlements.getFullUsage(agencyId),
      this.plans(),
      this.prisma.platformInvoice.findFirst({ where: { agencyId, planId: { not: null }, status: { in: OPEN } }, orderBy: { createdAt: 'desc' }, include: { plan: { select: { key: true, name: true } } } }),
      this.prisma.platformInvoice.findMany({ where: { agencyId, OR: [{ status: 'PAID' }, { planId: null, status: 'ISSUED' }] }, orderBy: { issuedAt: 'desc' }, take: 36, include: { plan: { select: { key: true, name: true } } } }),
    ]);
    const open = settings.salesOpen && canReceive(settings);
    const shape = ({ proofPath, seller: _s, buyer: _b, ...i }: NonNullable<typeof order>) => ({ ...i, hasProof: !!proofPath });
    return {
      ...plan,
      usage,
      plans,
      soon: soon(),
      salesOpen: open,
      graceDays: GRACE_DAYS,
      // Anybody can open the demo; the bank account is only for an agency that pays.
      bank: open && !demo ? { holder: settings.bankHolder, name: settings.bankName, rib: settings.bankRib, iban: settings.bankIban, swift: settings.bankSwift } : null,
      order: order && shape(order),
      invoices: invoices.map(shape),
    };
  }

  plans() {
    return this.prisma.plan.findMany({ where: { isPublic: true }, orderBy: { sortOrder: 'asc' }, select: PLAN_FIELDS });
  }

  async order(agencyId: string, planKey: string, months: 1 | 12, actorId: string) {
    const settings = await this.settings.get();
    if (!settings.salesOpen || !canReceive(settings)) throw new ConflictException({ code: 'SALES_CLOSED', message: 'The plans are not for sale yet. Everything is free for now.' });
    const plan = await this.prisma.plan.findFirst({ where: { key: planKey, isPublic: true, priceMonthly: { gt: 0 } } });
    if (!plan) throw new BadRequestException('Unknown plan.');

    const usage = await this.entitlements.getUsage(agencyId);
    for (const [name, limit, now] of [['cars', plan.maxCars, usage.cars], ['staff', plan.maxStaff, usage.staff]] as const) {
      if (limit !== null && now > limit) throw new ConflictException({ code: 'PLAN_TOO_SMALL', message: 'This plan is too small for your agency.', resource: name, limit, current: now });
    }
    const waiting = await this.prisma.platformInvoice.findFirst({ where: { agencyId, status: 'SENT' } });
    if (waiting) throw new ConflictException({ code: 'PAYMENT_WAITING', message: 'We are still checking your last payment.' });

    const sub = await this.prisma.subscription.findUnique({ where: { agencyId }, select: { id: true } });
    const reference = newReference();
    // One open order at a time: a new choice replaces the last one.
    const [, made] = await this.prisma.$transaction([
      this.prisma.platformInvoice.updateMany({ where: { agencyId, planId: { not: null }, status: 'ISSUED' }, data: { status: 'VOID' } }),
      this.prisma.platformInvoice.create({
        // The number of the invoice comes when it is paid; until then the reference stands in.
        data: { agencyId, subscriptionId: sub?.id, planId: plan.id, months, reference, number: reference, amount: priceFor(Number(plan.priceMonthly), months), status: 'ISSUED' },
      }),
    ]);
    await this.auditLogs.log(agencyId, actorId, 'PLAN_ORDER', 'PLATFORM_INVOICE', made.id, null, { plan: plan.key, months, amount: Number(made.amount) });
    await this.announce(agencyId, 'ORDER', { plan: plan.name, amount: this.money(made.amount), reference, bank: this.bank(settings) });
    return this.mine(agencyId);
  }

  /** "I sent the money", with or without a photo of the transfer. */
  async sent(agencyId: string, id: string, file: { buffer: Buffer; size: number } | undefined, actorId: string) {
    const order = await this.prisma.platformInvoice.findFirst({ where: { id, agencyId, planId: { not: null } }, include: { plan: true, agency: { select: { name: true } } } });
    if (!order) throw new NotFoundException('Order not found.');
    if (!OPEN.includes(order.status)) throw new ConflictException('This order is already closed.');
    let proofPath: string | undefined;
    if (file) {
      if (file.size > PROOF_LIMIT) throw new BadRequestException('This file is too big (5 MB at most).');
      const type = photoType(file.buffer) ?? (file.buffer.subarray(0, 5).toString('latin1') === '%PDF-' ? 'pdf' : null);
      if (!type) throw new BadRequestException('Only a photo or a PDF.');
      proofPath = `billing/${agencyId}/${randomUUID()}.${type}`;
      await this.files.upload(proofPath, file.buffer, type === 'pdf' ? 'application/pdf' : `image/${type === 'jpg' ? 'jpeg' : type}`);
    }
    const { count } = await this.prisma.platformInvoice.updateMany({ where: { id, status: { in: OPEN } }, data: { status: 'SENT', sentAt: new Date(), refusedNote: null, ...(proofPath ? { proofPath } : {}) } });
    if (!count) throw new ConflictException('This order is already closed.');
    if (proofPath && order.proofPath) await this.files.remove(order.proofPath);
    await this.auditLogs.log(agencyId, actorId, 'PAYMENT_SENT', 'PLATFORM_INVOICE', id, null, { reference: order.reference });
    if (order.status !== 'SENT') await this.tellTheTeam(order.agency.name, order.plan?.name ?? '', this.money(order.amount), order.reference ?? '');
    return this.mine(agencyId);
  }

  async cancelOrder(agencyId: string, id: string) {
    const { count } = await this.prisma.platformInvoice.updateMany({ where: { id, agencyId, planId: { not: null }, status: 'ISSUED' }, data: { status: 'VOID' } });
    if (!count) throw new ConflictException('This order can no longer be cancelled.');
    return this.mine(agencyId);
  }

  /** The owner wants the free plan: at the end of what is paid, or now when nothing is paid. */
  async stop(agencyId: string, stop: boolean, actorId: string) {
    const sub = await this.prisma.subscription.findUnique({ where: { agencyId }, include: { plan: true } });
    if (!sub) throw new NotFoundException('This agency has no plan.');
    const paid = sub.status !== 'TRIAL' && Number(sub.plan.priceMonthly) > 0 && !!sub.currentPeriodEnd && sub.currentPeriodEnd > new Date();
    if (stop && !paid) await this.toFree(agencyId, false);
    else await this.prisma.subscription.update({ where: { agencyId }, data: { cancelAtEnd: stop } });
    await this.auditLogs.log(agencyId, actorId, stop ? 'PLAN_STOP' : 'PLAN_KEEP', 'SUBSCRIPTION', sub.id, null, { plan: sub.plan.key });
    return this.mine(agencyId);
  }

  async paper(id: string, agencyId?: string): Promise<{ name: string; pdf: Buffer }> {
    const invoice = await this.prisma.platformInvoice.findFirst({ where: { id, ...(agencyId ? { agencyId } : {}) }, include: { plan: true, agency: true } });
    if (!invoice || invoice.status !== 'PAID' || !invoice.paidAt) throw new NotFoundException('Invoice not found.');
    const settings = await this.settings.get();
    const html = invoiceHtml(
      {
        number: invoice.number,
        reference: invoice.reference,
        paidAt: invoice.paidAt,
        plan: invoice.plan?.name ?? invoice.note ?? 'CarHub',
        months: invoice.months,
        from: invoice.periodStart,
        to: invoice.periodEnd,
        amount: Number(invoice.amount),
        seller: (invoice.seller as unknown as Seller) ?? this.seller(settings),
        buyer: (invoice.buyer as unknown as Buyer) ?? this.buyer(invoice.agency),
      },
      toEmailLocale(invoice.agency.emailLanguage),
    );
    return { name: `${invoice.number}.pdf`, pdf: await this.pdf.print(html) };
  }

  // ── The CarHub team ────────────────────────────────────────────────────────

  async desk() {
    const [settings, plans, orders, betaAgencies] = await Promise.all([
      this.settings.get(),
      this.prisma.plan.findMany({ where: { isPublic: true }, orderBy: { sortOrder: 'asc' }, include: { _count: { select: { subscriptions: true } } } }),
      this.prisma.platformInvoice.findMany({ where: { planId: { not: null }, status: { in: [...OPEN, 'PAID'] } }, orderBy: [{ createdAt: 'desc' }], take: 200, include: { plan: { select: { key: true, name: true } }, agency: { select: { id: true, name: true, city: true, businessPhone: true, contactEmail: true } } } }),
      this.prisma.agency.count({ where: { deletedAt: null, isDemo: false, OR: [{ subscription: null }, { subscription: { plan: { key: 'BETA' } } }] } }),
    ]);
    return {
      settings: { ...settings, ready: canReceive(settings) },
      plans,
      betaAgencies,
      orders: orders.map(({ proofPath, seller: _s, buyer: _b, ...o }) => ({ ...o, hasProof: !!proofPath })),
      soon: soon(),
    };
  }

  async openSales(open: boolean, actorId: string) {
    const settings = await this.settings.get();
    if (open && !canReceive(settings)) throw new ConflictException('Write your bank details first.');
    if (open === settings.salesOpen) return this.desk();
    await this.settings.set({ salesOpen: open, ...(open && !settings.openedAt ? { openedAt: new Date() } : {}) });
    if (open) await this.moveFirstAgencies(actorId);
    return this.desk();
  }

  /** The beta is over: the agencies that were here get a free month of a big plan, then they choose. */
  private async moveFirstAgencies(actorId: string) {
    const plan = await this.prisma.plan.findUniqueOrThrow({ where: { key: TRIAL_PLAN_KEY } });
    const agencies = await this.prisma.agency.findMany({ where: { deletedAt: null, isDemo: false, OR: [{ subscription: null }, { subscription: { plan: { key: 'BETA' } } }] }, select: { id: true } });
    const until = new Date(Date.now() + FIRST_AGENCIES_DAYS * DAY_MS);
    for (const { id } of agencies) {
      const data = { planId: plan.id, status: 'TRIAL', trialEndsAt: until, currentPeriodEnd: null, cancelAtEnd: false, note: 'First agencies: one free month.' };
      const sub = await this.prisma.subscription.upsert({ where: { agencyId: id }, create: { agencyId: id, ...data }, update: data });
      await this.prisma.agency.update({ where: { id }, data: { subscriptionTier: plan.key } });
      await this.auditLogs.log(id, actorId, 'SUBSCRIPTION_UPDATE', 'SUBSCRIPTION', sub.id, { plan: 'BETA' }, { plan: plan.key, status: 'TRIAL', trialEndsAt: until });
      await this.announce(id, 'OPENED', { plan: plan.name, until });
    }
  }

  async proof(id: string): Promise<{ url: string }> {
    const order = await this.prisma.platformInvoice.findUnique({ where: { id }, select: { proofPath: true } });
    if (!order?.proofPath) throw new NotFoundException('There is no proof.');
    return { url: await this.files.createSignedUrl(order.proofPath, 120) };
  }

  /** "The money arrived": the plan starts, the invoice gets its number. Two presses count once. */
  async accept(id: string, actorId: string) {
    const settings = await this.settings.get();
    const now = new Date();
    const done = await this.prisma.$transaction(async (tx) => {
      // One at a time: the numbers of the invoices follow each other.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7261)`;
      const order = await tx.platformInvoice.findUnique({ where: { id }, include: { plan: true, agency: true } });
      if (!order?.plan) throw new NotFoundException('Order not found.');
      if (!OPEN.includes(order.status)) throw new ConflictException('This order is already closed.');
      const sub = await tx.subscription.findUnique({ where: { agencyId: order.agencyId }, include: { plan: true } });

      const rate = Number(order.amount) / order.months;
      const paying = !!sub && sub.status !== 'TRIAL' && Number(sub.plan.priceMonthly) > 0;
      const end = paying ? sub.currentPeriodEnd : null;
      const samePlan = paying && sub.planId === order.planId;
      const until = paidUntil({ now, end, samePlan, oldRate: Number(sub?.monthlyRate ?? sub?.plan.priceMonthly ?? 0), newRate: rate, months: order.months });
      const from = samePlan && end && until.getTime() - end.getTime() < until.getTime() - now.getTime() ? end : now;

      const data = { planId: order.plan.id, status: 'ACTIVE', trialEndsAt: null, currentPeriodStart: from, currentPeriodEnd: until, months: order.months, monthlyRate: new Prisma.Decimal(rate.toFixed(2)), cancelAtEnd: false, canceledAt: null };
      const next = await tx.subscription.upsert({ where: { agencyId: order.agencyId }, create: { agencyId: order.agencyId, ...data }, update: data });
      await tx.agency.update({ where: { id: order.agencyId }, data: { subscriptionTier: order.plan.key } });
      const number = await nextInvoiceNumber(tx, now);
      await tx.platformInvoice.update({
        where: { id },
        data: { status: 'PAID', paidAt: now, issuedAt: now, number, periodStart: from, periodEnd: until, subscriptionId: next.id, refusedNote: null, seller: { ...this.seller(settings) }, buyer: { ...this.buyer(order.agency) } },
      });
      return { order, until, before: sub?.plan.key ?? null, subId: next.id, number };
    });
    const { order, until, before, subId, number } = done;
    await this.auditLogs.log(order.agencyId, actorId, 'SUBSCRIPTION_UPDATE', 'SUBSCRIPTION', subId, { plan: before }, { plan: order.plan!.key, status: 'ACTIVE', until, invoice: number });
    await this.announce(order.agencyId, 'PAID', { plan: order.plan!.name, amount: this.money(order.amount), reference: number, until });
    return this.desk();
  }

  async refuse(id: string, note: string | undefined, actorId: string) {
    const order = await this.prisma.platformInvoice.findUnique({ where: { id }, include: { plan: true } });
    if (!order?.plan) throw new NotFoundException('Order not found.');
    const { count } = await this.prisma.platformInvoice.updateMany({ where: { id, status: 'SENT' }, data: { status: 'ISSUED', sentAt: null, refusedNote: note?.trim() || 'NOT_FOUND' } });
    if (!count) throw new ConflictException('This order is not waiting for a check.');
    await this.auditLogs.log(order.agencyId, actorId, 'PAYMENT_REFUSED', 'PLATFORM_INVOICE', id, null, { note: note ?? null });
    await this.announce(order.agencyId, 'REFUSED', { plan: order.plan.name, amount: this.money(order.amount), reference: order.reference ?? '', note });
    return this.desk();
  }

  async updatePlan(key: string, data: Prisma.PlanUpdateInput) {
    const plan = await this.prisma.plan.findUnique({ where: { key } });
    if (!plan || !plan.isPublic) throw new NotFoundException('Unknown plan.');
    if (key === FREE_PLAN_KEY) delete data.priceMonthly; // Free stays free.
    else if (data.priceMonthly !== undefined && Number(data.priceMonthly) <= 0) throw new BadRequestException('A paid plan needs a price.');
    await this.prisma.plan.update({ where: { key }, data });
    return this.desk();
  }

  // ── Every day ──────────────────────────────────────────────────────────────

  /** Writes to the agencies in time and moves the ones whose time is over. Safe to run twice. */
  async daily(now = new Date()): Promise<{ told: number; moved: number }> {
    const done = { told: 0, moved: 0 };
    const settings = await this.settings.get();
    if (!settings.salesOpen) return done;
    const subs = await this.prisma.subscription.findMany({
      where: { status: { in: ['TRIAL', 'ACTIVE', 'PAST_DUE'] }, agency: { deletedAt: null, isDemo: false }, OR: [{ status: 'TRIAL' }, { currentPeriodEnd: { not: null } }] },
      include: { plan: true },
    });
    for (const sub of subs) {
      try {
        const id = sub.agencyId;
        if (sub.status === 'TRIAL') {
          const end = sub.trialEndsAt;
          if (!end) continue;
          if (end <= now) {
            await this.toFree(id, true);
            done.moved++;
          } else if (end.getTime() - now.getTime() < 3 * DAY_MS && (await this.once(id, `trial:${day(end)}`))) {
            await this.announce(id, 'TRIAL_SOON', { plan: sub.plan.name, until: end });
            done.told++;
          }
          continue;
        }
        const end = sub.currentPeriodEnd!;
        if (Number(sub.plan.priceMonthly) <= 0) continue;
        const left = end.getTime() - now.getTime();
        if (left <= (sub.cancelAtEnd ? 0 : -GRACE_DAYS * DAY_MS)) {
          await this.toFree(id, true);
          done.moved++;
        } else if (left <= 0) {
          await this.prisma.subscription.updateMany({ where: { id: sub.id, status: 'ACTIVE' }, data: { status: 'PAST_DUE' } });
          if (await this.once(id, `late:${day(end)}`)) {
            await this.announce(id, 'LATE', { plan: sub.plan.name, until: new Date(end.getTime() + GRACE_DAYS * DAY_MS) });
            done.told++;
          }
        } else if (left < 7 * DAY_MS && !sub.cancelAtEnd && (await this.once(id, `renew:${day(end)}`))) {
          const order = await this.renewal(sub);
          await this.announce(id, 'RENEW', { plan: sub.plan.name, until: end, ...(order ? { amount: this.money(order.amount), reference: order.reference ?? '', bank: this.bank(settings) } : {}) });
          done.told++;
        }
      } catch (err) {
        this.logger.error(`Plan of ${sub.agencyId}: ${(err as Error).message}`);
      }
    }
    return done;
  }

  /** The next bill is ready before the owner asks for it. An order that is already open stays. */
  private async renewal(sub: { id: string; agencyId: string; months: number; plan: { id: string; priceMonthly: Prisma.Decimal } }) {
    const open = await this.prisma.platformInvoice.findFirst({ where: { agencyId: sub.agencyId, planId: { not: null }, status: { in: OPEN } } });
    if (open) return open.status === 'ISSUED' ? open : null;
    const months = sub.months === 12 ? 12 : 1;
    const reference = newReference();
    return this.prisma.platformInvoice.create({ data: { agencyId: sub.agencyId, subscriptionId: sub.id, planId: sub.plan.id, months, reference, number: reference, amount: priceFor(Number(sub.plan.priceMonthly), months), status: 'ISSUED' } });
  }

  private async toFree(agencyId: string, announce: boolean) {
    const free = await this.prisma.plan.findUniqueOrThrow({ where: { key: FREE_PLAN_KEY } });
    await this.prisma.subscription.update({ where: { agencyId }, data: { planId: free.id, status: 'ACTIVE', trialEndsAt: null, currentPeriodStart: new Date(), currentPeriodEnd: null, monthlyRate: null, months: 1, cancelAtEnd: false } });
    await this.prisma.agency.update({ where: { id: agencyId }, data: { subscriptionTier: free.key } });
    if (announce) await this.announce(agencyId, 'FREE', { plan: free.name });
  }

  private async once(agencyId: string, key: string): Promise<boolean> {
    return (await this.prisma.sentReminder.createMany({ data: [{ key: `plan:${agencyId}:${key}`, agencyId }], skipDuplicates: true })).count > 0;
  }

  // ── Words ──────────────────────────────────────────────────────────────────

  private money = (amount: Prisma.Decimal | number) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(Number(amount)).replace(/\s/g, ' ')} MAD`;
  private bank = (s: Awaited<ReturnType<PlatformSettingsService['get']>>) => ({ holder: s.bankHolder ?? '', name: s.bankName ?? '', rib: s.bankRib ?? '', iban: s.bankIban ?? '' });
  private seller = (s: Awaited<ReturnType<PlatformSettingsService['get']>>): Seller => ({ name: s.companyName || s.bankHolder || 'CarHub', address: s.companyAddress, ice: s.companyIce, phone: s.companyPhone, vatRate: s.vatRate });
  private buyer = (a: { name: string; address: string | null; city: string; taxId: string | null; contactEmail: string }): Buyer => ({ name: a.name, address: a.address?.toLowerCase().includes(a.city.trim().toLowerCase()) ? a.address : [a.address, a.city].filter(Boolean).join(', '), ice: a.taxId, email: a.contactEmail });

  /** The bell for the owners, and one email. Never breaks what was just done. */
  private async announce(agencyId: string, kind: BillingEmailKind, data: Omit<BillingEmailData, 'link'>) {
    try {
      const agency = await this.prisma.agency.findUnique({ where: { id: agencyId }, select: { emailLanguage: true, contactEmail: true, users: { where: { role: 'OWNER' }, orderBy: { createdAt: 'asc' }, select: { id: true, email: true } } } });
      if (!agency) return;
      if (kind !== 'ORDER') await tell(this.prisma, this.push, agency.users.map((u) => u.id), { type: `PLAN_${kind}`, title: BELL[kind], body: data.plan, relatedType: 'Subscription', relatedId: agencyId });
      const to = agency.users[0]?.email ?? agency.contactEmail;
      if (!isRealAddress(to)) return;
      const locale = toEmailLocale(agency.emailLanguage);
      await this.email.send(to, renderEmail(locale, billingEmail(kind, locale, { ...data, link: `${this.site}/dashboard/billing` })));
    } catch (err) {
      this.logger.error(`Could not announce ${kind} to ${agencyId}: ${(err as Error).message}`);
    }
  }

  private async tellTheTeam(agency: string, plan: string, amount: string, reference: string) {
    try {
      const team = await this.prisma.user.findMany({ where: { role: 'ROOT_ADMIN' }, select: { id: true } });
      await tell(this.prisma, this.push, team.map((u) => u.id), { type: 'PAYMENT_TO_CHECK', title: 'A payment to check', body: `${agency}, ${amount}, ${reference}`, relatedType: 'PlatformInvoice' });
      await this.email.send(
        process.env.ALARM_EMAIL || 'support@carhub.codes',
        renderEmail('en', {
          subject: `A payment to check: ${agency}, ${amount}`,
          title: 'A payment to check',
          lines: ['An agency says that it sent the money. Look at your bank account. When the money is there, press “The money arrived”.'],
          facts: [['Agency', agency], ['Plan', plan], ['Amount', amount], ['Reference', reference]],
          button: 'Open the payments',
          link: `${this.site}/admin/payments`,
          footer: 'You get this email because you run CarHub.',
        }),
      );
    } catch (err) {
      this.logger.error(`Could not announce a payment: ${(err as Error).message}`);
    }
  }
}

const day = (d: Date) => d.toISOString().slice(0, 10);
