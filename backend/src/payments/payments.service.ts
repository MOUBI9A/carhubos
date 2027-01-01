import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { mayUse } from '../common/may-use';
import { PrismaService } from '../prisma/prisma.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { CreatePaymentDto, ReceiveMoneyDto } from './dto/payments.dto';

@Injectable()
export class PaymentsService {
  constructor(
    private prisma: PrismaService,
    private analytics: AnalyticsService,
    private auditLogs: AuditLogsService,
    @Optional() private push?: PushService,
  ) {}

  // Capped like findRecent below (100 rows) — same "stays snappy, full
  // history is a reports job" rationale, this endpoint just had no cap yet.
  async findAllPending(agencyId: string) {
    return this.prisma.payment.findMany({
      where: {
        status: 'PENDING',
        invoice: { agencyId },
      },
      include: {
        createdBy: { select: { name: true } },
        invoice: {
          include: {
            booking: {
              include: { customer: true, car: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  /**
   * Recent verified payments (income + refunds) for the finance ledger.
   * Caps at 100 rows so the UI stays snappy; full history is a later reports job.
   */
  async findRecent(agencyId: string, limit = 100) {
    return this.prisma.payment.findMany({
      where: {
        status: 'VERIFIED',
        invoice: { agencyId },
      },
      include: {
        invoice: {
          include: {
            booking: {
              include: { customer: true, car: true },
            },
          },
        },
      },
      orderBy: { date: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }

  /**
   * Clients who have the car (or gave it back) and did not pay everything, the oldest first.
   * Money that an agent took and nobody checked yet is not asked for twice.
   */
  async owing(agencyId: string) {
    const rows = await this.prisma.$queryRaw<
      { id: string; status: string; startDate: Date; endDate: Date; firstName: string; lastName: string; phone: string; brand: string; model: string; licensePlate: string; imageUrl: string | null; left: Prisma.Decimal }[]
    >`
      SELECT b."id", b."status", b."startDate", b."endDate", c."firstName", c."lastName", c."phone", car."brand", car."model", car."licensePlate", car."imageUrl",
             SUM(GREATEST(i."amount" - COALESCE(p."got", 0), 0)) AS "left"
      FROM "Invoice" i
      JOIN "Booking" b ON b."id" = i."bookingId" AND b."status" IN ('ACTIVE', 'OVERDUE', 'COMPLETED')
      JOIN "Customer" c ON c."id" = b."customerId"
      JOIN "Car" car ON car."id" = b."carId"
      LEFT JOIN LATERAL (
        SELECT SUM(CASE WHEN "type" = 'REFUND' THEN -"amount" ELSE "amount" END) AS "got"
        FROM "Payment" WHERE "invoiceId" = i."id" AND "status" IN ('VERIFIED', 'PENDING')
      ) p ON true
      WHERE i."agencyId" = ${agencyId} AND i."status" IN ('DUE', 'PARTIAL')
      GROUP BY b."id", c."id", car."id"
      HAVING SUM(GREATEST(i."amount" - COALESCE(p."got", 0), 0)) > 0
      ORDER BY b."endDate" ASC, b."id" ASC`;
    return {
      count: rows.length,
      total: rows.reduce((n, r) => n.plus(r.left), new Prisma.Decimal(0)),
      items: rows.slice(0, 200).map(({ firstName, lastName, phone, brand, model, licensePlate, imageUrl, ...r }) => ({ ...r, customer: { firstName, lastName, phone }, car: { brand, model, licensePlate, imageUrl } })),
    };
  }

  /** Invoices that still wait for money, with what is left to pay. Newest first. */
  async findOpenInvoices(agencyId: string, limit = 200) {
    const invoices = await this.prisma.invoice.findMany({
      where: { agencyId, status: { in: ['DUE', 'PARTIAL'] }, booking: { status: { not: 'CANCELLED' } } },
      include: {
        payments: { where: { status: { in: ['VERIFIED', 'PENDING'] } }, select: { amount: true, type: true } },
        booking: {
          select: {
            startDate: true,
            endDate: true,
            customer: { select: { firstName: true, lastName: true } },
            car: { select: { brand: true, model: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 500),
    });
    return invoices.map(({ payments, ...invoice }) => {
      const paid = payments.reduce(
        (sum, p) => (p.type === 'REFUND' ? sum.minus(p.amount) : sum.plus(p.amount)),
        new Prisma.Decimal(0),
      );
      const left = invoice.amount.minus(paid);
      return {
        id: invoice.id,
        label: invoice.label,
        amount: invoice.amount,
        left: left.lt(0) ? new Prisma.Decimal(0) : left,
        booking: invoice.booking,
      };
    });
  }

  /** The bills of one booking (the rental, then each extra), each with what is left to pay. */
  private async billsOf(db: Prisma.TransactionClient | PrismaService, agencyId: string, bookingId: string) {
    const booking = await db.booking.findFirst({
      where: { id: bookingId, agencyId },
      select: {
        carId: true,
        status: true,
        invoices: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            amount: true,
            status: true,
            payments: { where: { status: { in: ['VERIFIED', 'PENDING'] } }, orderBy: { date: 'asc' }, select: { id: true, amount: true, type: true, method: true, status: true, date: true } },
          },
        },
      },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    const zero = new Prisma.Decimal(0);
    const sum = (rows: { amount: Prisma.Decimal; type: string }[]) => rows.reduce((n, p) => (p.type === 'REFUND' ? n.minus(p.amount) : n.plus(p.amount)), zero);
    const bills = booking.invoices.map((i) => {
      const paid = sum(i.payments.filter((p) => p.status === 'VERIFIED'));
      const waiting = sum(i.payments.filter((p) => p.status === 'PENDING'));
      // Nobody pays for a rental that does not happen: only what is not given back yet is still there.
      const total = i.status === 'CANCELLED' ? zero : booking.status === 'CANCELLED' ? paid.plus(waiting) : i.amount;
      return { id: i.id, amount: i.amount, total, paid, waiting, left: Prisma.Decimal.max(zero, total.minus(paid).minus(waiting)), payments: i.payments };
    });
    return { carId: booking.carId, status: booking.status, bills };
  }

  /** What the client of a booking paid, what still waits for a check, and what is left. */
  async forBooking(agencyId: string, bookingId: string) {
    const { bills } = await this.billsOf(this.prisma, agencyId, bookingId);
    const add = (key: 'total' | 'paid' | 'waiting' | 'left') => bills.reduce((n, b) => n.plus(b[key]), new Prisma.Decimal(0));
    return {
      total: add('total'),
      paid: add('paid'),
      waiting: add('waiting'),
      left: add('left'),
      // One payment at the desk can cover the rental and an extra: the person sees it as one.
      payments: Object.values(
        bills
          .flatMap((b) => b.payments)
          .reduce<Record<string, { id: string; ids: string[]; amount: Prisma.Decimal; type: string; method: string; status: string; date: Date }>>((all, p) => {
            const key = [p.date.toISOString(), p.type, p.method, p.status].join();
            all[key] = { ...p, ids: [...(all[key]?.ids ?? []), p.id], amount: p.amount.plus(all[key]?.amount ?? 0) };
            return all;
          }, {}),
      ).sort((a, b) => a.date.getTime() - b.date.getTime()),
    };
  }

  /**
   * Money from a client at the desk. It pays the oldest bill of the booking first, then the extras.
   * Never more than what is left, also when two people press at the same moment.
   */
  async receive(agencyId: string, user: { id: string; rights?: Set<string> }, bookingId: string, dto: ReceiveMoneyDto) {
    const checked = mayUse(user, 'payment.verify');
    const date = new Date();
    const carId = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "bookingId" = ${bookingId} AND "agencyId" = ${agencyId} ORDER BY "id" FOR UPDATE`;
      const { carId, bills } = await this.billsOf(tx, agencyId, bookingId);
      let rest = new Prisma.Decimal(dto.amount).toDecimalPlaces(2);
      const left = bills.reduce((n, b) => n.plus(b.left), new Prisma.Decimal(0));
      if (rest.gt(left)) throw new BadRequestException(`The client owes ${left.toFixed(2)} MAD, not more.`);
      for (const bill of bills) {
        const part = Prisma.Decimal.min(rest, bill.left);
        if (part.lte(0)) continue;
        await tx.payment.create({
          data: { amount: part, type: 'INCOME', method: dto.method, reference: dto.reference, status: checked ? 'VERIFIED' : 'PENDING', verifiedById: checked ? user.id : null, createdById: user.id, date, invoiceId: bill.id },
        });
        if (checked) await this.reconcileInvoice(tx, bill.id, bill.amount);
        rest = rest.minus(part);
      }
      return carId;
    });
    await this.auditLogs.log(agencyId, user.id, 'MONEY_RECEIVED', 'BOOKING', bookingId, null, { amount: dto.amount, method: dto.method, checked });
    if (checked) await this.analytics.calculateCarRoi(agencyId, carId);
    else await this.tellTheBoss(agencyId, user.id, bookingId, dto.amount);
    return this.forBooking(agencyId, bookingId);
  }

  /** The booking is cancelled and the client had paid: the owner or a manager writes what goes back. */
  async giveBack(agencyId: string, actorId: string, bookingId: string, dto: ReceiveMoneyDto) {
    const carId = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "bookingId" = ${bookingId} AND "agencyId" = ${agencyId} ORDER BY "id" FOR UPDATE`;
      const { carId, status, bills } = await this.billsOf(tx, agencyId, bookingId);
      if (status !== 'CANCELLED') throw new ConflictException('Change the price of the booking. The difference goes back to the client.');
      let rest = new Prisma.Decimal(dto.amount).toDecimalPlaces(2);
      const here = bills.reduce((n, b) => n.plus(b.paid), new Prisma.Decimal(0));
      if (rest.gt(here)) throw new BadRequestException(`The client paid ${here.toFixed(2)} MAD, not more.`);
      const date = new Date();
      for (const bill of [...bills].reverse()) {
        const part = Prisma.Decimal.min(rest, bill.paid);
        if (part.lte(0)) continue;
        await tx.payment.create({ data: { invoiceId: bill.id, amount: part, type: 'REFUND', method: dto.method, reference: dto.reference, status: 'VERIFIED', verifiedById: actorId, createdById: actorId, date } });
        if (bill.paid.eq(part) && bill.waiting.isZero()) await tx.invoice.update({ where: { id: bill.id }, data: { status: 'CANCELLED' } });
        rest = rest.minus(part);
      }
      return carId;
    });
    await this.auditLogs.log(agencyId, actorId, 'MONEY_BACK', 'BOOKING', bookingId, null, { amount: dto.amount, method: dto.method });
    await this.analytics.calculateCarRoi(agencyId, carId);
    return this.forBooking(agencyId, bookingId);
  }

  /** An agent took money: the owner and the managers look if it is really there. */
  private async tellTheBoss(agencyId: string, agentId: string, bookingId: string, amount: number) {
    try {
      const [team, agent, booking] = await Promise.all([
        this.prisma.user.findMany({ where: { agencyId, role: { in: ['OWNER', 'MANAGER'] }, closedAt: null }, select: { id: true } }),
        this.prisma.user.findUnique({ where: { id: agentId }, select: { name: true } }),
        this.prisma.booking.findUnique({ where: { id: bookingId }, select: { customer: { select: { firstName: true, lastName: true } } } }),
      ]);
      await tell(this.prisma, this.push, team.map((m) => m.id), {
        type: 'MONEY_TAKEN',
        title: 'An agent received money. Please check it',
        body: `${amount} MAD, ${booking?.customer.firstName ?? ''} ${booking?.customer.lastName ?? ''} (${agent?.name ?? ''})`,
        relatedType: 'Booking',
        relatedId: bookingId,
      });
    } catch {
      // The payment is saved; the message is only a courtesy.
    }
  }

  /**
   * Record a partial/full income payment or a refund against an invoice.
   * Reconciles the invoice when the payment is VERIFIED (auto-verify or explicit).
   */
  async create(
    agencyId: string,
    user: { id: string; rights?: Set<string> },
    dto: CreatePaymentDto,
  ) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id: dto.invoiceId, agencyId },
      include: { booking: true },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found.');
    }
    if (invoice.status === 'CANCELLED') {
      throw new ConflictException('Cannot record payments against a cancelled invoice.');
    }

    const amount = new Prisma.Decimal(dto.amount).toDecimalPlaces(2);
    if (amount.lte(0)) {
      throw new BadRequestException('Amount must be greater than zero.');
    }

    // Who checks the money may write it as checked; what an agent writes waits for that check.
    const canAutoVerify = mayUse(user, 'payment.verify');
    if (dto.type === 'REFUND' && !canAutoVerify) throw new ForbiddenException('Only the owner or a manager can give money back.');
    const autoVerify = dto.autoVerify !== false && canAutoVerify;
    const status = autoVerify ? 'VERIFIED' : 'PENDING';

    if (dto.type === 'REFUND') {
      // Fast, advisory pre-check outside any transaction — rejects an
      // obviously-bad refund immediately with a clear message. NOT the
      // enforcement boundary: a PENDING (non-auto-verified) refund doesn't
      // touch the net-income aggregate until it's later verified, and an
      // auto-verified refund is re-checked below UNDER LOCK, which is what
      // actually closes the race.
      const netCents = await this.netVerifiedIncomeCents(this.prisma, invoice.id);
      const refundCents = amount.times(100).toNumber();
      if (refundCents > netCents) {
        throw new BadRequestException(
          `Refund of ${amount.toFixed(2)} MAD exceeds net verified income ` +
            `(${(netCents / 100).toFixed(2)} MAD) on this invoice.`,
        );
      }
    }

    const payment = await this.prisma.$transaction(async (tx) => {
      // An auto-verified refund mutates the aggregate immediately (unlike a
      // PENDING one), so THIS is the actual race window — re-check under
      // the invoice row lock, using a read through `tx` so it sees any
      // concurrent refund that committed while this transaction waited for
      // the lock.
      if (dto.type === 'REFUND' && autoVerify) {
        await this.lockInvoiceForRefund(tx, invoice.id);
        const netCents = await this.netVerifiedIncomeCents(tx, invoice.id);
        const refundCents = amount.times(100).toNumber();
        if (refundCents > netCents) {
          throw new BadRequestException(
            `Refund of ${amount.toFixed(2)} MAD exceeds net verified income ` +
              `(${(netCents / 100).toFixed(2)} MAD) on this invoice.`,
          );
        }
      }

      const created = await tx.payment.create({
        data: {
          amount,
          type: dto.type,
          method: dto.method ?? 'CASH',
          reference: dto.reference,
          status,
          verifiedById: autoVerify ? user.id : null,
          createdById: user.id,
          date: new Date(),
          invoiceId: invoice.id,
        },
      });

      if (autoVerify) {
        await this.reconcileInvoice(tx, invoice.id, invoice.amount);
      }

      return created;
    });

    await this.auditLogs.log(agencyId, user.id, dto.type === 'REFUND' ? 'MONEY_BACK' : 'MONEY_RECEIVED', 'PAYMENT', payment.id, null, { bookingId: invoice.bookingId, amount: payment.amount, method: payment.method, checked: autoVerify });
    if (!autoVerify && !canAutoVerify) await this.tellTheBoss(agencyId, user.id, invoice.bookingId, dto.amount);

    if (autoVerify && dto.type === 'INCOME' && invoice.booking?.carId) {
      await this.analytics.calculateCarRoi(agencyId, invoice.booking.carId);
    }

    return payment;
  }

  /** The route asks for the right `payment.verify`. */
  async verify(paymentId: string, userId: string, agencyId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { invoice: { include: { booking: true } } },
    });

    // Tenant scope (IDOR): a payment whose invoice belongs to another agency is
    // invisible to this caller — surface as 404, never leak its existence.
    if (!payment || payment.invoice.agencyId !== agencyId) {
      throw new NotFoundException('Payment record not found.');
    }

    // Only PENDING payments can be verified — blocks double-verify / VOID replay.
    if (payment.status !== 'PENDING') {
      throw new ConflictException('Only pending payments can be verified.');
    }

    const updatedPayment = await this.prisma.$transaction(async (tx) => {
      if (payment.type === 'REFUND') {
        // THE RACE this closes: two concurrent verify() calls on two
        // DIFFERENT pending refunds for the same invoice. Previously this
        // check read via `this.prisma` outside any transaction, so both
        // could read the same pre-commit net-income figure, both pass, both
        // commit — refunding more than was ever paid in. Locking the
        // invoice row first serializes the two transactions; the second to
        // acquire the lock re-reads (via `tx`) an aggregate that already
        // reflects the first's committed refund.
        await this.lockInvoiceForRefund(tx, payment.invoiceId);
        const netCents = await this.netVerifiedIncomeCents(tx, payment.invoiceId);
        const refundCents = payment.amount.times(100).toNumber();
        if (refundCents > netCents) {
          throw new BadRequestException(
            `Refund of ${payment.amount.toFixed(2)} MAD exceeds net verified income ` +
              `(${(netCents / 100).toFixed(2)} MAD) on this invoice.`,
          );
        }
      }

      const verified = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: 'VERIFIED',
          verifiedById: userId,
          date: new Date(),
        },
      });

      await this.reconcileInvoice(tx, payment.invoiceId, payment.invoice.amount);

      return verified;
    });

    await this.auditLogs.log(agencyId, userId, 'MONEY_CHECKED', 'PAYMENT', paymentId, null, { bookingId: payment.invoice.bookingId, amount: payment.amount, type: payment.type });

    // BP Pillar C: Trigger ROI recalculation as new real liquidity entered the system
    if (payment.type === 'INCOME') {
      await this.analytics.calculateCarRoi(agencyId, payment.invoice.booking.carId);
    }

    return updatedPayment;
  }

  /**
   * Settle an online CheckoutSession from a confirmed gateway payment. Called by
   * the webhook path (no auth context — the gateway is the caller; the session's
   * own agencyId/invoice are the authority). IDEMPOTENT: the PENDING→PAID
   * transition is an updateMany guard inside the transaction, so a webhook the
   * gateway delivers more than once (or two racing deliveries) settles the
   * invoice exactly once — only the delivery that actually flips the row creates
   * the VERIFIED payment and reconciles. The amount charged is the session's own
   * Prisma.Decimal (set from the invoice at checkout time) — never a
   * gateway-reported number — so a tampered webhook amount can't over-settle.
   * Reuses reconcileInvoice, the same path manual payments use.
   */
  async settleCheckout(providerRef: string, method = 'CARD') {
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.checkoutSession.findUnique({
        where: { providerRef },
        include: { invoice: true, targetPlan: true },
      });
      if (!session) {
        throw new NotFoundException('Checkout session not found.');
      }

      if (session.purpose === 'SAAS_SUBSCRIPTION') {
        return this.settleSubscriptionCheckout(tx, session);
      }

      if (!session.invoiceId || !session.invoice) {
        // Non-invoice, non-subscription checkout — nothing to reconcile.
        return { settled: false as const, reason: 'no-invoice' };
      }

      // Idempotency guard: only the first delivery flips PENDING → PAID.
      const flip = await tx.checkoutSession.updateMany({
        where: { id: session.id, status: 'PENDING' },
        data: { status: 'PAID', paidAt: new Date() },
      });
      if (flip.count === 0) {
        return { settled: false as const, alreadySettled: true };
      }

      await tx.payment.create({
        data: {
          amount: session.amount,
          method,
          type: 'INCOME',
          status: 'VERIFIED',
          reference: providerRef,
          invoiceId: session.invoiceId,
          date: new Date(),
        },
      });

      await this.reconcileInvoice(tx, session.invoiceId, session.invoice.amount);
      return { settled: true as const };
    });
  }

  /**
   * Settle a SAAS_SUBSCRIPTION checkout (V1, founder-locked 2026-07-27):
   * one-shot, full new-plan price, no proration, applies immediately on this
   * settlement. Mirrors SaasAdminService.updateSubscription's field writes
   * (Subscription.planId + status, Agency.subscriptionTier mirror, an
   * AuditLog 'SUBSCRIPTION_UPDATE' with the same before/after shape) so the
   * founder console's manual path and this webhook path stay consistent no
   * matter which one touched a given agency last — the founder accepted the
   * concurrent-write risk between them for V1 rather than adding cross-path
   * locking.
   *
   * The PlatformInvoice is created HERE, already PAID — not at
   * checkout-creation time — so a failed/expired checkout never leaves a
   * phantom ISSUED invoice behind. V1's failed-payment rule is a silent
   * no-op: the CheckoutSession fails (handled generically in
   * CheckoutService.handleWebhook) and nothing else ever changes.
   */
  private async settleSubscriptionCheckout(
    tx: Prisma.TransactionClient,
    session: Prisma.CheckoutSessionGetPayload<{
      include: { invoice: true; targetPlan: true };
    }>,
  ) {
    // Idempotency guard: only the first delivery flips PENDING → PAID.
    const flip = await tx.checkoutSession.updateMany({
      where: { id: session.id, status: 'PENDING' },
      data: { status: 'PAID', paidAt: new Date() },
    });
    if (flip.count === 0) {
      return { settled: false as const, alreadySettled: true };
    }

    if (!session.targetPlanId || !session.targetPlan) {
      // Defensive: createSubscriptionCheckout always sets this. A session
      // that reaches here without it is a data-integrity error, not a normal
      // decline — surface it rather than silently "succeeding" into a
      // no-op plan change nobody would ever notice.
      throw new ConflictException(
        'Subscription checkout is missing its target plan.',
      );
    }

    const sub = await tx.subscription.findUnique({
      where: { agencyId: session.agencyId },
      include: { plan: true },
    });
    if (!sub) {
      throw new NotFoundException('Subscription not found for this agency.');
    }

    // Sequential-ish human invoice number: CARHUB-<year>-<seq> — same scheme
    // as SaasAdminService.issueInvoice's manual invoices.
    const year = new Date().getFullYear();
    const count = await tx.platformInvoice.count();
    const number = `CARHUB-${year}-${String(count + 1).padStart(4, '0')}`;
    const periodStart = new Date();
    const periodEnd = new Date(periodStart);
    periodEnd.setMonth(periodEnd.getMonth() + 1);

    const invoice = await tx.platformInvoice.create({
      data: {
        number,
        agencyId: session.agencyId,
        subscriptionId: sub.id,
        amount: session.amount,
        status: 'PAID',
        periodStart,
        periodEnd,
        paidAt: new Date(),
        note: `Self-serve upgrade to ${session.targetPlan.name} via ${session.provider}.`,
      },
    });

    await tx.checkoutSession.update({
      where: { id: session.id },
      data: { platformInvoiceId: invoice.id },
    });

    const updatedSub = await tx.subscription.update({
      where: { agencyId: session.agencyId },
      data: { planId: session.targetPlanId, status: 'ACTIVE' },
      include: { plan: { select: { key: true, name: true } } },
    });

    await tx.agency.update({
      where: { id: session.agencyId },
      data: { subscriptionTier: session.targetPlan.key },
    });

    await this.auditLogs.log(
      session.agencyId,
      `webhook:${session.provider}`,
      'SUBSCRIPTION_UPDATE',
      'SUBSCRIPTION',
      updatedSub.id,
      { plan: sub.plan.key, status: sub.status, trialEndsAt: sub.trialEndsAt },
      {
        plan: updatedSub.plan.key,
        status: updatedSub.status,
        trialEndsAt: updatedSub.trialEndsAt,
      },
    );

    return { settled: true as const };
  }

  /**
   * Net verified INCOME − REFUND in integer cents for an invoice. Takes an
   * explicit client so callers protecting against the refund race (see
   * `lockInvoiceForRefund`) can pass the transaction's own `tx` and read
   * under that transaction's row lock, instead of always reading through
   * `this.prisma` outside any transaction.
   */
  private async netVerifiedIncomeCents(
    client: Pick<PrismaService, 'payment'> | Prisma.TransactionClient,
    invoiceId: string,
  ): Promise<number> {
    const [incomeAgg, refundAgg] = await Promise.all([
      client.payment.aggregate({
        where: { invoiceId, status: 'VERIFIED', type: 'INCOME' },
        _sum: { amount: true },
      }),
      client.payment.aggregate({
        where: { invoiceId, status: 'VERIFIED', type: 'REFUND' },
        _sum: { amount: true },
      }),
    ]);
    const income = (incomeAgg._sum.amount ?? new Prisma.Decimal(0)).times(100).toNumber();
    const refund = (refundAgg._sum.amount ?? new Prisma.Decimal(0)).times(100).toNumber();
    return income - refund;
  }

  /**
   * Pessimistic row lock on the invoice for the lifetime of the current
   * transaction — closes the refund-verification race (two concurrent
   * verifies of two DIFFERENT PENDING refunds on the SAME invoice, each
   * reading the same pre-commit net-income figure via `this.prisma` before
   * either committed, both passing the affordability check, both over-
   * refunding). `SELECT ... FOR UPDATE` blocks a second transaction taking
   * the same lock until the first commits/rolls back, so the second
   * transaction's own `netVerifiedIncomeCents` read (below, using `tx`)
   * always sees the first refund's committed effect before deciding its own.
   */
  private async lockInvoiceForRefund(tx: Prisma.TransactionClient, invoiceId: string) {
    await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId} FOR UPDATE`;
  }

  /**
   * Reconcile invoice status from verified payments.
   * Net paid = VERIFIED INCOME − VERIFIED REFUND (integer cents).
   * PAID when net ≥ invoice.amount; PARTIAL when net > 0; else DUE.
   */
  private async reconcileInvoice(
    tx: Prisma.TransactionClient,
    invoiceId: string,
    invoiceAmount: Prisma.Decimal,
  ) {
    const totalCents = invoiceAmount.times(100).toNumber();

    const [incomeAgg, refundAgg] = await Promise.all([
      tx.payment.aggregate({
        where: { invoiceId, status: 'VERIFIED', type: 'INCOME' },
        _sum: { amount: true },
      }),
      tx.payment.aggregate({
        where: { invoiceId, status: 'VERIFIED', type: 'REFUND' },
        _sum: { amount: true },
      }),
    ]);

    const incomeCents = (incomeAgg._sum.amount ?? new Prisma.Decimal(0))
      .times(100)
      .toNumber();
    const refundCents = (refundAgg._sum.amount ?? new Prisma.Decimal(0))
      .times(100)
      .toNumber();
    const paidCents = incomeCents - refundCents;

    const invoiceStatus =
      paidCents >= totalCents ? 'PAID' : paidCents > 0 ? 'PARTIAL' : 'DUE';

    await tx.invoice.update({
      where: { id: invoiceId },
      data: { status: invoiceStatus },
    });
  }
}
