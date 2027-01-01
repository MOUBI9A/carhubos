import { BenefitsService } from '../care/benefits.service';
import { lessOff } from '../care/rules';
import { accountOf } from '../client-accounts/join';
import {
  Injectable,
  Optional,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto, UpdateBookingDto } from './dto/bookings.dto';
import { HandoverDto, handoverData } from './dto/handover.dto';
import { UpdateDepositDto, CaptureDepositDto } from './dto/deposit.dto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { WebhooksService } from '../webhooks/webhooks.service';
import { PdfEngineService } from '../pdf-engine/pdf-engine.service';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { TrustService } from '../trust/trust.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { AutomationEngine } from '../automations/automation-engine.service';
import { ExtraKind, extraKm, extraPrice, NO_RULES, quote } from '../prices/price-rules';
import { PricesService } from '../prices/prices.service';
import { addToBill } from './extras.service';
import { sameDaysWhere } from './overlap';

@Injectable()
export class BookingsService {
  constructor(
    private prisma: PrismaService,
    private auditLogs: AuditLogsService,
    private webhooks: WebhooksService,
    private pdfEngine: PdfEngineService,
    private trust: TrustService,
    private entitlements: EntitlementsService,
    // Optional so the manual-construction unit specs (which pass the 6 deps
    // above) keep compiling; Nest always injects it in the app since
    // BookingsModule imports AutomationsModule.
    private automationEngine?: AutomationEngine,
    @Optional() private prices?: PricesService,
    @Optional() private benefits?: BenefitsService,
    @Optional() private push?: PushService,
  ) {}

  /** The client with an account reads in the bell (and on the phone) what happened with the booking. */
  async tellTheClient(booking: { id: string; renterId: string | null; startDate: Date; endDate: Date; car: { brand: string; model: string } }, type: 'BOOKING_APPROVED' | 'BOOKING_CANCELLED') {
    if (!booking.renterId) return;
    const day = (d: Date) => d.toISOString().slice(0, 10);
    await tell(this.prisma, this.push, [booking.renterId], {
      type,
      title: type === 'BOOKING_APPROVED' ? 'Your booking is confirmed' : 'Your booking is cancelled',
      body: `${booking.car.brand} ${booking.car.model}, ${day(booking.startDate)} → ${day(booking.endDate)}`,
      relatedType: 'Booking',
      relatedId: booking.id,
    }).catch(() => undefined); // The booking is saved; the message is only a courtesy.
  }

  private async rules(agencyId: string) {
    return (await this.prices?.rules(agencyId)) ?? NO_RULES;
  }

  async may(user: { id: string; agencyId: string; role?: string }, capability: string) {
    if (user.role === 'ROOT_ADMIN') return true;
    const member = await this.prisma.agencyMembership.findUnique({
      where: { userId_agencyId: { userId: user.id, agencyId: user.agencyId } },
      select: { capabilities: true },
    });
    return !!member?.capabilities.includes(capability);
  }

  /** A special price is money the agency gives away, so not everybody may write one. */
  async assertMayChangePrice(user: { id: string; agencyId: string; role?: string }) {
    if (!(await this.may(user, 'payment.verify'))) {
      throw new ForbiddenException('Only the owner or a manager can change the price.');
    }
  }

  /** A client that an agency blocked for something serious: the owner or a manager decides, with a reason. */
  async assertMayUnblock(user: { id: string; agencyId: string; role?: string }) {
    if (!(await this.may(user, 'payment.verify'))) {
      throw new ForbiddenException('Only the owner or a manager can book a blocked client.');
    }
  }

  async create(
    agencyId: string,
    createBookingDto: CreateBookingDto,
    actorId: string,
    /** Lines with a fixed amount: what a visitor saw on the website. */
    agreedExtras?: { kind: ExtraKind; amount: number }[],
    /** The team writes it at the desk: nobody has to accept it again. */
    confirmed = false,
    /** `price` is what the website showed, not a price somebody agreed on: a loyal client still pays less. */
    websitePrice = false,
  ) {
    // SaaS gates: block suspended tenants, then enforce the plan's monthly
    // booking quota (no-op on unlimited/BETA plans).
    await this.entitlements.assertOperating(agencyId);
    await this.entitlements.assertWithinLimit(agencyId, 'bookings');

    const { carId, customerId, startDate, endDate, depositAmount, depositMethod } =
      createBookingDto;
    const start = new Date(startDate);
    const end = new Date(endDate);

    // 1. Check if car exists and belongs to agency
    const car = await this.prisma.car.findFirst({
      where: { id: carId, agencyId },
      include: { documents: true },
    });
    if (!car) {
      throw new NotFoundException('Car not found');
    }

    // 2. THE GUARDIAN: Hard Lock Check
    // A car cannot be booked if it has EXPIRED mandatory documents
    const expiredMandatoryDoc = car.documents.find(
      (doc) =>
        doc.isMandatory &&
        (doc.status === 'EXPIRED' || new Date(doc.expiryDate) < new Date()),
    );

    if (expiredMandatoryDoc) {
      // Logic BP Pillar A: Auto-log refusal if blocked by compliance
      await this.prisma.refusalLog.create({
        data: {
          agencyId,
          customerName: 'Attempted Booking',
          customerPhone: 'N/A',
          requestedCarType: car.brand,
          requestedStartDate: start,
          requestedEndDate: end,
          potentialRevenue: 0,
          status: 'LOST',
        },
      });
      throw new ForbiddenException(
        `Vehicle Hard-Locked: ${expiredMandatoryDoc.type} is expired.`,
      );
    }

    // 3. Check if customer exists
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, agencyId },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    // 3b. THE TRUST NETWORK: block renters carrying an active cross-agency
    // blacklist flag (CRITICAL/HIGH), unless a manager supplies an override
    // reason — which is written to the Audit Trail. Mirrors the Guardian lock.
    const blockingFlag = await this.trust.blockingFlagForCustomer(
      agencyId,
      customerId,
    );
    // Blocked by the agency itself, or by another agency for something serious.
    if (blockingFlag || customer.status === 'BLACKLISTED') {
      if (!createBookingDto.overrideReason) {
        await this.prisma.refusalLog.create({
          data: {
            agencyId,
            customerName: `${customer.firstName} ${customer.lastName}`,
            customerPhone: customer.phone,
            requestedCarType: car.brand,
            requestedStartDate: start,
            requestedEndDate: end,
            potentialRevenue: 0,
            status: 'LOST',
          },
        });
        throw new ForbiddenException(
          blockingFlag
            ? `Renter Hard-Locked by the Trust Network: ${blockingFlag.reason} ` +
                `(flagged by ${blockingFlag.agency?.name ?? 'another agency'}). ` +
                `Manager override required.`
            : 'Renter Hard-Locked: this agency blocked the client. Manager override required.',
        );
      }
      // Override path — record who bypassed the network flag and why.
      await this.auditLogs.log(
        agencyId,
        actorId,
        'TRUST_OVERRIDE',
        'CUSTOMER',
        customerId,
        undefined,
        {
          flagId: blockingFlag?.id,
          reason: blockingFlag?.reason ?? 'BLOCKED_BY_THE_AGENCY',
          overrideReason: createBookingDto.overrideReason,
        },
      );
    }

    // The rental also appears in the page of the client, when they have one.
    const renterId = await accountOf(this.prisma, customer);

    // 4. Validate dates
    if (start >= end) {
      throw new BadRequestException('End date must be after start date');
    }

    // 5. Check for overlaps
    // A REQUESTED booking still reserves the car for these dates — it must
    // block conflicting requests, not just APPROVED/ACTIVE ones, otherwise
    // two pending requests for the same dates can both later be approved.
    const overlappingBooking = await this.prisma.booking.findFirst({
      where: {
        carId,
        status: { in: ['REQUESTED', 'APPROVED', 'ACTIVE', 'OVERDUE'] },
        ...sameDaysWhere(start, end),
      },
    });

    if (overlappingBooking) {
      // LOG REFUSAL: capture demand for full fleet
      const diffTime = Math.abs(end.getTime() - start.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      await this.prisma.refusalLog.create({
        data: {
          agencyId,
          customerName: `${customer.firstName} ${customer.lastName}`,
          customerPhone: customer.phone,
          requestedCarType: car.brand,
          requestedStartDate: start,
          requestedEndDate: end,
          // pricePerDay is Prisma.Decimal — keep the multiply in Decimal space.
          potentialRevenue: car.pricePerDay.times(diffDays),
          status: 'WAITING',
        },
      });
      throw new BadRequestException(
        'Car is already booked for these dates. Added to waitlist.',
      );
    }

    // 6. Calculate total price
    // The rules of the agency decide (long rentals, weekends, seasons). quote() gives
    // whole cents; from there the price/VAT chain stays in Decimal space.
    const rules = await this.rules(agencyId);
    const normal = quote(Number(car.pricePerDay), start.toISOString().slice(0, 10), end.toISOString().slice(0, 10), rules);
    // A loyal client, or a gift. A price that a person agreed on already is the last word.
    const special = createBookingDto.price !== undefined && !websitePrice;
    const benefit = special ? undefined : await this.benefits?.of(agencyId, customerId);
    const off = benefit?.percent ?? 0;
    const totalPrice = new Prisma.Decimal(lessOff(createBookingDto.price ?? normal.total, off)).toDecimalPlaces(2);
    const extras =
      agreedExtras ??
      [...new Set(createBookingDto.extras ?? [])].flatMap((kind) => {
        const e = rules.extras[kind];
        return e ? [{ kind, amount: extraPrice(e, normal.days) }] : [];
      });

    // 7. Create booking, invoice, and initial PENDING payment in a transaction
    const booking = await this.prisma.$transaction(async (tx) => {
      const deposit = new Prisma.Decimal(depositAmount ?? 0).toDecimalPlaces(2);
      if (deposit.lt(0)) {
        throw new BadRequestException('depositAmount cannot be negative.');
      }

      // The check above can be a moment old. Hold the car and look again, so two
      // people saving at the same second can never both get it.
      await tx.$queryRaw`SELECT "id" FROM "Car" WHERE "id" = ${carId} FOR UPDATE`;
      const taken = await tx.booking.findFirst({
        where: {
          carId,
          status: { in: ['REQUESTED', 'APPROVED', 'ACTIVE', 'OVERDUE'] },
          ...sameDaysWhere(start, end),
        },
        select: { id: true },
      });
      if (taken) throw new ConflictException('Car is already booked for these dates.');

      const b = await tx.booking.create({
        data: {
          startDate: start,
          endDate: end,
          totalPrice,
          depositAmount: deposit,
          depositMethod: depositMethod ?? 'CASH',
          // Deposit starts PENDING until hand-over (ACTIVE) holds it.
          depositStatus: 'PENDING',
          agencyId,
          carId,
          customerId,
          renterId,
          status: confirmed ? 'APPROVED' : 'REQUESTED',
          ...(off ? { offPercent: off, offWhy: benefit?.why } : {}),
          ...handoverData(createBookingDto),
        },
      });

      // VAT is INCLUSIVE (founder decision): totalPrice is the gross the renter
      // pays; taxAmount is the 20% VAT *embedded* in it = total × 20/120.
      // The invoice/payment total stays == totalPrice (VAT is not added on top).
      const taxAmount = totalPrice.times(20).dividedBy(120).toDecimalPlaces(2);
      // The open bill is what the client owes. A payment is written when money really comes.
      await tx.invoice.create({
        data: {
          amount: totalPrice,
          taxAmount,
          agencyId,
          bookingId: b.id,
          status: 'DUE',
        },
      });

      if (benefit?.giftId && !(await this.benefits?.use(tx, benefit.giftId, b.id))) throw new ConflictException('This gift was used a moment ago. Try again.');

      let full = b;
      for (const line of extras) {
        await addToBill(tx, { agencyId, bookingId: b.id, actorId, ...line });
        full = { ...full, totalPrice: full.totalPrice.plus(line.amount) };
      }
      return full;
    });

    if (special && createBookingDto.price !== normal.total) {
      await this.auditLogs.log(agencyId, actorId, 'SPECIAL_PRICE', 'BOOKING', booking.id, { price: normal.total }, { price: createBookingDto.price });
    }

    // 8. FORENSIC AUDIT
    await this.auditLogs.log(
      agencyId,
      actorId,
      'CREATE_BOOKING',
      'BOOKING',
      booking.id,
      null,
      booking,
    );

    // 9. TRIGGER WEBHOOK
    await this.webhooks.trigger(agencyId, 'BOOKING_CREATED', booking);

    // 10. Fire this agency's BOOKING_CREATED automation rules (persisted user
    // rules; safe actions only, never throws — see AutomationEngine.runTrigger).
    await this.automationEngine?.runTrigger(agencyId, 'BOOKING_CREATED', {
      subject: `${car.brand} ${car.model} (${car.licensePlate}), ${start.toISOString().slice(0, 10)}`,
      detail: `${customer.firstName} ${customer.lastName}, ${customer.phone}`,
    });

    return booking;
  }

  /**
   * `status`/`from`/`to`/`page`/`pageSize` are all optional and additive — when
   * none are supplied this returns the same flat array as before (existing
   * frontend callers are unaffected). Passing them moves filtering/paging from
   * in-memory JS to the SQL query, which is the actual perf fix.
   *
   * `from`/`to` use **overlap** semantics (not "starts-within"): a booking is
   * returned when it intersects the window, i.e. `startDate <= to AND
   * endDate >= from`. This is what a date-range UI like the scheduler grid needs
   * — a rental that began before `from` but is still running must still appear,
   * not be dropped. The owner scheduler now fetches only its visible window.
   */
  /** Where and at what hour the car is given and taken back, and the word for the team. */
  async handover(agencyId: string, id: string, dto: HandoverDto, actorId: string) {
    const fields = { givePlace: true, giveTime: true, backPlace: true, backTime: true, note: true } as const;
    const before = await this.prisma.booking.findFirst({ where: { id, agencyId }, select: { status: true, ...fields } });
    if (!before) throw new NotFoundException('Booking not found');
    if (before.status === 'CANCELLED') throw new BadRequestException('This booking is cancelled.');
    const data = handoverData(dto);
    if (Object.keys(data).length) {
      const after = await this.prisma.booking.update({ where: { id }, data, select: fields });
      const { status: _status, ...old } = before;
      await this.auditLogs.log(agencyId, actorId, 'BOOKING_HANDOVER', 'BOOKING', id, old, after);
    }
    return this.findOne(agencyId, id);
  }

  async findAll(
    agencyId: string,
    query?: { status?: string; depositStatus?: string; from?: string; to?: string; page?: number; pageSize?: number },
  ) {
    const where: Prisma.BookingWhereInput = { agencyId };
    if (query?.status) where.status = query.status;
    if (query?.depositStatus) where.depositStatus = query.depositStatus;
    // Overlap window: keep every booking that intersects [from, to], including
    // ones that started before `from` and are still running (endDate >= from).
    if (query?.to) where.startDate = { lte: new Date(query.to) };
    // A late car is still out, whatever its planned last day was.
    if (query?.from) where.OR = [{ endDate: { gte: new Date(query.from) } }, { status: 'OVERDUE' }];

    const paginate = query?.page !== undefined || query?.pageSize !== undefined;
    const page = Math.max(1, query?.page ?? 1);
    const pageSize = Math.min(200, Math.max(1, query?.pageSize ?? 25));

    const findManyArgs: Prisma.BookingFindManyArgs = {
      where,
      include: {
        car: true,
        customer: true,
        // Finance UI needs invoice ids/status for partial payment recording.
        invoices: { select: { id: true, amount: true, status: true, taxAmount: true, label: true } },
        extras: { orderBy: { createdAt: 'asc' } },
        // "Signed" on the booking, without the text and the drawing.
        contracts: { where: { status: 'SIGNED' }, select: { id: true, signedAt: true, signerName: true }, orderBy: { signedAt: 'desc' }, take: 1 },
        // A client waiting for more days: shown on the booking until somebody answers.
        extensions: {
          where: { status: 'PENDING' },
          select: { id: true, newEndDate: true, extraPrice: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    };

    if (!paginate) {
      // The calendar asks for some weeks and gets all of them; a question without days gets the newest.
      return this.prisma.booking.findMany({ ...findManyArgs, take: query?.from && query?.to ? 5000 : 500 });
    }

    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({ ...findManyArgs, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.booking.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async findOne(agencyId: string, id: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id, agencyId },
      include: {
        car: true,
        customer: true,
        invoices: true,
        extras: { orderBy: { createdAt: 'asc' } },
        // "Signed" on the booking, without the text and the drawing.
        contracts: { where: { status: 'SIGNED' }, select: { id: true, signedAt: true, signerName: true }, orderBy: { signedAt: 'desc' }, take: 1 },
        extensions: { where: { status: 'PENDING' }, select: { id: true, newEndDate: true, extraPrice: true } },
        // The check of the car before and after, with photos: one line in the booking window.
        guardianReports: { select: { phase: true, status: true, mileage: true, fuelLevel: true } },
      },
    });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    return booking;
  }

  /** Legal lifecycle transitions — terminal states cannot be reopened. */
  private static readonly STATUS_TRANSITIONS: Record<string, string[]> = {
    REQUESTED: ['APPROVED', 'CANCELLED'],
    APPROVED: ['ACTIVE', 'CANCELLED'],
    ACTIVE: ['OVERDUE', 'COMPLETED'],
    OVERDUE: ['COMPLETED', 'CANCELLED'],
    COMPLETED: [],
    CANCELLED: [],
  };

  async updateStatus(
    agencyId: string,
    id: string,
    status: string,
    actorId: string,
    desk: { km?: number; fuel?: number; chargeKm?: boolean; depositReceived?: boolean } = {},
    /** May take money away from a bill. */
    mayForgive = true,
  ) {
    const booking = await this.findOne(agencyId, id);

    const allowed = BookingsService.STATUS_TRANSITIONS[booking.status] ?? [];
    if (!allowed.includes(status)) {
      throw new BadRequestException(
        allowed.length === 0
          ? `Booking is ${booking.status} — a terminal state that cannot be changed.`
          : `Illegal transition ${booking.status} → ${status}. Allowed: ${allowed.join(', ')}.`,
      );
    }

    if (!mayForgive && ((booking.status === 'OVERDUE' && status === 'CANCELLED') || desk.chargeKm === false)) {
      throw new ForbiddenException('Only the owner or a manager can take money off a bill.');
    }

    const leaves = status === 'ACTIVE';
    const comesBack = status === 'COMPLETED';
    if (comesBack && desk.km !== undefined && booking.kmOut != null && desk.km < booking.kmOut) {
      throw new BadRequestException(`The car left with ${booking.kmOut} km. It cannot come back with less.`);
    }
    const rules = comesBack && desk.km !== undefined && desk.chargeKm !== false ? await this.rules(agencyId) : NO_RULES;

    const { updated: updatedBooking, lateFee, already } = await this.prisma.$transaction(async (tx) => {
      // One at a time: the car first, then the booking. Two people can press the same button at
      // the same moment, and the client must pay the late days only once.
      await tx.$queryRaw`SELECT "id" FROM "Car" WHERE "id" = ${booking.carId} FOR UPDATE`;
      const [now] = (await tx.$queryRaw<{ status: string }[]>`SELECT "status"::text AS "status" FROM "Booking" WHERE "id" = ${id} FOR UPDATE`) ?? [];
      if (now?.status && now.status !== booking.status) {
        if (now.status !== status) throw new ConflictException('This rental was just changed by a colleague. Open it again.');
        return { updated: await tx.booking.findUniqueOrThrow({ where: { id } }), lateFee: null, already: true };
      }

      // Re-check for a conflicting booking INSIDE the transaction before
      // flipping to APPROVED/ACTIVE. Closes the check-then-act race where
      // two overlapping REQUESTED bookings for the same car both get
      // approved concurrently.
      if (status === 'APPROVED' || status === 'ACTIVE') {
        const conflictingBooking = await tx.booking.findFirst({
          where: {
            carId: booking.carId,
            id: { not: booking.id },
            status: { in: ['REQUESTED', 'APPROVED', 'ACTIVE', 'OVERDUE'] },
            ...sameDaysWhere(booking.startDate, booking.endDate),
          },
        });
        if (conflictingBooking) {
          throw new ConflictException(
            'Car is already booked for overlapping dates by another booking.',
          );
        }
      }

      // Sync the vehicle's status with the rental lifecycle
      if (status === 'ACTIVE') {
        await tx.car.update({
          where: { id: booking.carId },
          data: { status: 'RENTED' },
        });
      } else if ((status === 'COMPLETED' || status === 'CANCELLED') && ['ACTIVE', 'OVERDUE'].includes(booking.status)) {
        // Only release the car if it is actually out with this rental: a cancelled request for next
        // month says nothing about the car that another client drives today. And never stomp a
        // MAINTENANCE / OUT_OF_SERVICE flag set by the workshop.
        await tx.car.updateMany({
          where: { id: booking.carId, status: 'RENTED' },
          data: { status: 'AVAILABLE' },
        });
      }

      // Nobody owes money for a rental that does not happen. What was already paid stays in the
      // books until it is given back.
      if (status === 'CANCELLED') {
        await tx.invoice.updateMany({
          where: { bookingId: id, status: 'DUE', payments: { none: { status: { in: ['PENDING', 'VERIFIED'] } } } },
          data: { status: 'CANCELLED' },
        });
      }

      // A question for more days that nobody answered ends with the rental.
      if (comesBack || status === 'CANCELLED') {
        await tx.extensionRequest?.updateMany({ where: { bookingId: id, status: 'PENDING' }, data: { status: 'REFUSED', decidedAt: new Date() } });
      }

      const depositPatch: Prisma.BookingUpdateInput = { status };
      if (leaves) Object.assign(depositPatch, { leftAt: new Date(), kmOut: desk.km ?? booking.kmOut ?? booking.car.mileage ?? null, fuelOut: desk.fuel ?? booking.fuelOut ?? null });
      if (comesBack) Object.assign(depositPatch, { backAt: new Date(), kmIn: desk.km ?? null, fuelIn: desk.fuel ?? null });
      if ((leaves || comesBack) && desk.km !== undefined) {
        // The papers, the service reminder and the next contract all read this number.
        await tx.car.update({ where: { id: booking.carId }, data: { mileage: desk.km } });
      }
      // The deposit is in the hand of the agency only when somebody says so, never by itself.
      if (
        leaves &&
        desk.depositReceived &&
        booking.depositStatus === 'PENDING' &&
        booking.depositAmount.gt(0)
      ) {
        depositPatch.depositStatus = 'HELD';
      }

      const updated = await tx.booking.update({
        where: { id },
        data: depositPatch,
      });

      // Late fee: a late car is charged for every day after its planned return, at its
      // own daily rate. It is an open bill until the client pays.
      let lateFee: { daysLate: number; amount: Prisma.Decimal; invoiceId: string } | null = null;
      const mayOwe = comesBack && (booking.status === 'OVERDUE' || rules.kmPrice > 0);
      const billed = mayOwe && !!(await tx.invoice.findFirst({ where: { bookingId: id }, select: { id: true } }));
      if (billed && booking.status === 'OVERDUE') {
        const daysLate = Math.max(1, Math.ceil((Date.now() - booking.endDate.getTime()) / 86_400_000));
        const amount = booking.car.pricePerDay.times(daysLate).toDecimalPlaces(2);
        const line = await addToBill(tx, { agencyId, bookingId: id, kind: 'LATE', label: String(daysLate), amount, actorId });
        lateFee = { daysLate, amount, invoiceId: line.invoiceId };
      }

      // Kilometers over the limit of the agency.
      if (billed && desk.km !== undefined && booking.kmOut != null) {
        const days = quote(0, booking.startDate.toISOString().slice(0, 10), booking.endDate.toISOString().slice(0, 10)).days;
        const over = extraKm(booking.kmOut, desk.km, days, rules);
        if (over.price > 0) await addToBill(tx, { agencyId, bookingId: id, kind: 'KM', label: String(over.km), amount: over.price, actorId });
      }

      return { updated, lateFee, already: false };
    });
    // The colleague's click did everything already: no second message, no second line in the history.
    if (already) return updatedBooking;

    // BP Pillar C: Forensic audit of status change
    await this.auditLogs.log(
      agencyId,
      actorId,
      'UPDATE_BOOKING_STATUS',
      'BOOKING',
      id,
      { oldStatus: booking.status },
      {
        newStatus: status,
        // Money that is not asked for any more is written down with the name of who decided it.
        ...(status === 'CANCELLED' ? { billCancelled: booking.totalPrice } : {}),
        ...(desk.chargeKm === false ? { kmNotCharged: true } : {}),
      },
    );

    if (lateFee) {
      await this.auditLogs.log(
        agencyId,
        actorId,
        'LATE_FEE_CHARGE',
        'BOOKING',
        id,
        { endDate: booking.endDate },
        {
          daysLate: lateFee.daysLate,
          amount: lateFee.amount.toNumber(),
          invoiceId: lateFee.invoiceId,
        },
      );
    }

    // Not to the person who did it: a client can also cancel their own request.
    if ((status === 'APPROVED' || status === 'CANCELLED') && booking.renterId !== actorId) {
      await this.tellTheClient(booking, status === 'APPROVED' ? 'BOOKING_APPROVED' : 'BOOKING_CANCELLED');
    }

    // TRIGGER WEBHOOK
    await this.webhooks.trigger(agencyId, 'BOOKING_STATUS_UPDATED', updatedBooking);

    if (status === 'COMPLETED') {
      await this.automationEngine?.runTrigger(agencyId, 'BOOKING_COMPLETED', {
        subject: `${booking.car.brand} ${booking.car.model} (${booking.car.licensePlate}), ${new Date().toISOString().slice(0, 10)}`,
        detail: `${booking.customer.firstName} ${booking.customer.lastName}, ${booking.customer.phone}`,
      });
    }

    return updatedBooking;
  }

  /**
   * Capture (set amount) a security deposit while still PENDING.
   * Used when deposit was 0 at booking create and is collected later at contract.
   */
  async captureDeposit(
    agencyId: string,
    bookingId: string,
    actorId: string,
    dto: CaptureDepositDto,
  ) {
    const booking = await this.findOne(agencyId, bookingId);
    if (booking.depositStatus !== 'PENDING') {
      throw new ConflictException(
        `Cannot capture deposit while status is ${booking.depositStatus}.`,
      );
    }
    if (['COMPLETED', 'CANCELLED'].includes(booking.status)) {
      throw new ConflictException('Cannot capture deposit on a closed booking.');
    }

    const amount = new Prisma.Decimal(dto.amount).toDecimalPlaces(2);
    const updated = await this.prisma.booking.update({
      where: { id: bookingId },
      data: {
        depositAmount: amount,
        depositMethod: dto.method ?? booking.depositMethod,
        depositStatus: 'PENDING',
      },
    });

    await this.auditLogs.log(
      agencyId,
      actorId,
      'CAPTURE_DEPOSIT',
      'BOOKING',
      bookingId,
      { depositAmount: booking.depositAmount, depositStatus: booking.depositStatus },
      { depositAmount: amount, depositStatus: 'PENDING' },
    );

    return updated;
  }

  /**
   * Deposit lifecycle transitions:
   *   HOLD   — PENDING → HELD (hand-over capture)
   *   RETURN — HELD → RETURNED (full release; no payment row — deposit is off-books)
   *   CLAIM  — HELD → CLAIMED + an optional damage line on the bill
   */
  async updateDeposit(
    agencyId: string,
    bookingId: string,
    actorId: string,
    dto: UpdateDepositDto,
  ) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, agencyId },
      include: {
        invoices: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    const before = {
      depositStatus: booking.depositStatus,
      depositAmount: booking.depositAmount,
      depositMethod: booking.depositMethod,
    };

    if (dto.action === 'HOLD') {
      if (booking.depositStatus !== 'PENDING') {
        throw new ConflictException(
          `HOLD requires depositStatus PENDING (got ${booking.depositStatus}).`,
        );
      }
      if (!booking.depositAmount.gt(0)) {
        throw new BadRequestException(
          'Cannot hold a zero deposit — capture an amount first.',
        );
      }
      const updated = await this.prisma.booking.update({
        where: { id: bookingId },
        data: {
          depositStatus: 'HELD',
          ...(dto.method ? { depositMethod: dto.method } : {}),
        },
      });
      await this.auditLogs.log(
        agencyId,
        actorId,
        'HOLD_DEPOSIT',
        'BOOKING',
        bookingId,
        before,
        { depositStatus: 'HELD', note: dto.note },
      );
      return updated;
    }

    if (dto.action === 'RETURN') {
      if (booking.depositStatus !== 'HELD') {
        throw new ConflictException(
          `RETURN requires depositStatus HELD (got ${booking.depositStatus}).`,
        );
      }
      // Only the first of two requests wins: a deposit that was just kept for a damage
      // cannot be given back at the same moment.
      const given = await this.prisma.booking.updateMany({
        where: { id: bookingId, agencyId, depositStatus: 'HELD' },
        data: { depositStatus: 'RETURNED' },
      });
      if (given.count === 0) {
        throw new ConflictException('RETURN requires depositStatus HELD — this deposit was already updated by another request.');
      }
      const updated = { ...booking, depositStatus: 'RETURNED' as const };
      await this.auditLogs.log(
        agencyId,
        actorId,
        'RETURN_DEPOSIT',
        'BOOKING',
        bookingId,
        before,
        { depositStatus: 'RETURNED', note: dto.note },
      );
      return updated;
    }

    // CLAIM
    if (booking.depositStatus !== 'HELD') {
      throw new ConflictException(
        `CLAIM requires depositStatus HELD (got ${booking.depositStatus}).`,
      );
    }

    const claimExtra = new Prisma.Decimal(dto.claimAmount ?? 0).toDecimalPlaces(2);
    if (claimExtra.lt(0)) {
      throw new BadRequestException('claimAmount cannot be negative.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // Compound-`where` guard closes the check-then-act race: the outer
      // `depositStatus !== 'HELD'` check above reads via `this.prisma`
      // before this transaction opens, so two concurrent CLAIM calls can
      // both pass it before either commits. Re-asserting `depositStatus:
      // 'HELD'` in the update's own `where` means only the FIRST to commit
      // actually flips the row; a loser's `updateMany` matches zero rows
      // and aborts here — before it adds the damage to the bill —
      // instead of both racers each adding their own damage line.
      const claimResult = await tx.booking.updateMany({
        where: { id: bookingId, depositStatus: 'HELD' },
        data: { depositStatus: 'CLAIMED' },
      });
      if (claimResult.count === 0) {
        throw new ConflictException(
          'CLAIM requires depositStatus HELD — this deposit was already updated by another request.',
        );
      }
      const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });

      // A damage that costs more than the deposit: an open line on the bill, until the client pays it.
      // The deposit itself stays with the agency, outside the bill.
      if (claimExtra.gt(0)) await addToBill(tx, { agencyId, bookingId, kind: 'DAMAGE', label: dto.note, amount: claimExtra, actorId });

      return b;
    });

    await this.auditLogs.log(
      agencyId,
      actorId,
      'CLAIM_DEPOSIT',
      'BOOKING',
      bookingId,
      before,
      {
        depositStatus: 'CLAIMED',
        claimAmount: claimExtra,
        note: dto.note,
      },
    );

    return updated;
  }

  /** The price of a car on some days, with the rules of the agency. */
  async getPricingQuote(agencyId: string, carId: string, startDate: string, endDate: string) {
    const car = await this.prisma.car.findFirst({
      where: { id: carId, agencyId },
      select: { id: true, brand: true, model: true, pricePerDay: true },
    });
    if (!car) throw new NotFoundException('Car not found');
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
      throw new BadRequestException('Choose the day the car leaves and the day it comes back.');
    }
    const price = quote(Number(car.pricePerDay), start.toISOString().slice(0, 10), end.toISOString().slice(0, 10), await this.rules(agencyId));
    return { carId: car.id, brand: car.brand, model: car.model, pricePerDay: car.pricePerDay, ...price };
  }
}
