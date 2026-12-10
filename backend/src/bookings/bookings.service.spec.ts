import { BookingsService } from './bookings.service';
import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PricingService } from '../pricing/pricing.service';

/**
 * Unit tests for the late-fee charge in updateStatus(): an OVERDUE booking
 * being closed out is charged for every day past its scheduled return, at the
 * car's own daily rate (a real rate already on the booking — never invented).
 * A mocked Prisma is sufficient — this is about the money math and call shape,
 * not the DB. The other transitions (deposit HOLD, car status sync, general
 * audit/webhook) are pre-existing and untouched by this change.
 */
function makeTx() {
  return {
    booking: {
      findFirst: jest.fn().mockResolvedValue(null), // no conflicting booking
      update: jest.fn().mockResolvedValue({ id: 'b1', status: 'COMPLETED' }),
    },
    invoice: {
      findFirst: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    payment: {
      create: jest.fn().mockResolvedValue({ id: 'pay-late' }),
      aggregate: jest.fn(),
    },
    car: { update: jest.fn(), updateMany: jest.fn() },
    // F3: updateStatus now takes a per-car advisory lock (tx.$executeRaw) before
    // the overlap recheck; mock it so the late-fee tests don't hit a missing fn.
    $executeRaw: jest.fn().mockResolvedValue(0),
  };
}

function makePrisma(tx: ReturnType<typeof makeTx>) {
  return {
    booking: { findFirst: jest.fn() },
    $transaction: jest.fn((cb: any) => cb(tx)),
  };
}

function makeServices() {
  return {
    auditLogs: { log: jest.fn() },
    webhooks: { trigger: jest.fn() },
    pdfEngine: {},
    trust: {},
    entitlements: {},
  };
}

// Fixed epoch so daysLate math (Date.now() - endDate) is deterministic —
// avoids real-clock flakiness where a few ms between test setup and the code
// under test reading Date.now() pushes Math.ceil() to the next day.
const FIXED_NOW = new Date('2026-07-20T12:00:00.000Z').getTime();

function makeOverdueBooking(daysAgo: number) {
  return {
    id: 'b1',
    agencyId: 'agency-1',
    status: 'OVERDUE',
    depositStatus: 'HELD',
    depositAmount: { gt: () => false },
    carId: 'car-1',
    endDate: new Date(FIXED_NOW - daysAgo * 86_400_000),
    car: {
      pricePerDay: {
        times: (n: number) => ({
          toDecimalPlaces: () => ({
            toNumber: () => 300 * n,
            toFixed: (d: number) => (300 * n).toFixed(d),
            gt: () => 300 * n > 0,
          }),
        }),
        toFixed: (d: number) => (300).toFixed(d),
      },
    },
  };
}

describe('BookingsService.updateStatus — late fee', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(FIXED_NOW);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('charges a late fee when closing an OVERDUE booking with an open invoice', async () => {
    const tx = makeTx();
    tx.invoice.findFirst.mockResolvedValue({
      id: 'inv-1',
      amount: { times: () => ({ toNumber: () => 100000 }) }, // 1000.00 MAD in cents
    });
    tx.payment.aggregate
      .mockResolvedValueOnce({
        _sum: { amount: { times: () => ({ toNumber: () => 100000 }) } },
      }) // income
      .mockResolvedValueOnce({ _sum: { amount: null } }); // refund

    const prisma = makePrisma(tx);
    const services = makeServices();
    const svc = new BookingsService(
      prisma as any,
      services.auditLogs as any,
      services.webhooks as any,
      services.pdfEngine as any,
      services.trust as any,
      services.entitlements as any,
    );

    const booking = makeOverdueBooking(3);
    jest.spyOn(svc, 'findOne').mockResolvedValue(booking as any);

    await svc.updateStatus('agency-1', 'b1', 'COMPLETED', 'actor-1');

    expect(tx.payment.create).toHaveBeenCalledTimes(1);
    const paymentArg = tx.payment.create.mock.calls[0][0].data;
    expect(paymentArg.amount.toNumber()).toBe(900); // 3 days late * 300 MAD/day
    expect(paymentArg.type).toBe('INCOME');
    expect(paymentArg.status).toBe('VERIFIED');
    expect(paymentArg.invoiceId).toBe('inv-1');
    expect(paymentArg.reference).toMatch(/Late fee/);

    // A LATE_FEE_CHARGE audit entry is written alongside the standard one.
    const auditActions = services.auditLogs.log.mock.calls.map((c) => c[2]);
    expect(auditActions).toContain('LATE_FEE_CHARGE');
    expect(auditActions).toContain('UPDATE_BOOKING_STATUS');
  });

  it('does not charge a late fee when there is no invoice to attach it to', async () => {
    const tx = makeTx();
    tx.invoice.findFirst.mockResolvedValue(null);

    const prisma = makePrisma(tx);
    const services = makeServices();
    const svc = new BookingsService(
      prisma as any,
      services.auditLogs as any,
      services.webhooks as any,
      services.pdfEngine as any,
      services.trust as any,
      services.entitlements as any,
    );

    jest.spyOn(svc, 'findOne').mockResolvedValue(makeOverdueBooking(2) as any);

    await svc.updateStatus('agency-1', 'b1', 'COMPLETED', 'actor-1');

    expect(tx.payment.create).not.toHaveBeenCalled();
    const auditActions = services.auditLogs.log.mock.calls.map((c) => c[2]);
    expect(auditActions).not.toContain('LATE_FEE_CHARGE');
  });

  it('never charges a late fee for a booking that was not OVERDUE', async () => {
    const tx = makeTx();
    const prisma = makePrisma(tx);
    const services = makeServices();
    const svc = new BookingsService(
      prisma as any,
      services.auditLogs as any,
      services.webhooks as any,
      services.pdfEngine as any,
      services.trust as any,
      services.entitlements as any,
    );

    const activeBooking = { ...makeOverdueBooking(0), status: 'ACTIVE' };
    jest.spyOn(svc, 'findOne').mockResolvedValue(activeBooking as any);

    await svc.updateStatus('agency-1', 'b1', 'COMPLETED', 'actor-1');

    expect(tx.invoice.findFirst).not.toHaveBeenCalled();
    expect(tx.payment.create).not.toHaveBeenCalled();
  });
});

/**
 * findAll's optional filters. The critical one is `from`/`to`: they must use
 * OVERLAP semantics (startDate <= to AND endDate >= from) so the scheduler grid
 * doesn't silently drop a rental that began before the window but is still
 * running. A mocked Prisma that records the `where`/pagination args is enough —
 * this is about the query shape, not the DB.
 */
describe('BookingsService.findAll — overlap window + pagination', () => {
  function makeSvc(
    findMany: jest.Mock,
    count: jest.Mock = jest.fn().mockResolvedValue(0),
  ) {
    const prisma = { booking: { findMany, count } };
    return new BookingsService(
      prisma as any,
      { log: jest.fn() } as any,
      { trigger: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
    );
  }

  it('returns the same flat array (tenant-scoped only) when no params are given', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 'b1' }]);
    const svc = makeSvc(findMany);

    const result = await svc.findAll('agency-1');

    expect(result).toEqual([{ id: 'b1' }]);
    expect(findMany.mock.calls[0][0].where).toEqual({ agencyId: 'agency-1' });
    expect(findMany.mock.calls[0][0].skip).toBeUndefined();
  });

  it('filters on overlap (startDate <= to AND endDate >= from), not startDate alone', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const svc = makeSvc(findMany);

    const from = '2026-07-01T00:00:00.000Z';
    const to = '2026-07-15T00:00:00.000Z';
    await svc.findAll('agency-1', { from, to });

    const where = findMany.mock.calls[0][0].where;
    expect(where.agencyId).toBe('agency-1');
    // The regression guard: a booking that STARTED before the window but ends
    // inside it must still match — impossible with a startDate-only `gte` filter.
    expect(where.startDate).toEqual({ lte: new Date(to) });
    expect(where.endDate).toEqual({ gte: new Date(from) });
  });

  it('still returns a flat array (no envelope) when only from/to are given', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 'b1' }]);
    const svc = makeSvc(findMany);

    const result = await svc.findAll('agency-1', {
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-15T00:00:00.000Z',
    });

    expect(Array.isArray(result)).toBe(true); // scheduler consumes a flat array
    expect(findMany.mock.calls[0][0].skip).toBeUndefined();
  });

  it('returns a paginated envelope only when page/pageSize are supplied', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 'b1' }]);
    const svc = makeSvc(findMany, jest.fn().mockResolvedValue(42));

    const result = await svc.findAll('agency-1', { page: 2, pageSize: 10 });

    expect(result).toEqual({
      items: [{ id: 'b1' }],
      total: 42,
      page: 2,
      pageSize: 10,
    });
    expect(findMany.mock.calls[0][0].skip).toBe(10); // (page - 1) * pageSize
    expect(findMany.mock.calls[0][0].take).toBe(10);
  });
});

describe('BookingsService.getPricingQuote — dynamic pricing', () => {
  it('returns rate tier quote with weekly discount for 7 days', async () => {
    const prisma = {
      car: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'car-1',
          brand: 'Hyundai',
          model: 'Tucson',
          pricePerDay: new Prisma.Decimal(400),
        }),
      },
    };

    const svc = new BookingsService(
      prisma as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const quote = await svc.getPricingQuote(
      'agency-1',
      'car-1',
      '2026-04-01T10:00:00Z',
      '2026-04-08T10:00:00Z',
    );

    expect(quote.carId).toBe('car-1');
    expect(quote.days).toBe(7);
    expect(quote.durationTier).toBe('WEEKLY');
    // 400 * 0.90 = 360 MAD/day -> 2520 MAD total
    expect(quote.totalPriceMad.toString()).toBe('2520');
  });

  it('throws NotFoundException when car does not exist or belongs to another agency', async () => {
    const prisma = {
      car: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };

    const svc = new BookingsService(
      prisma as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await expect(
      svc.getPricingQuote(
        'agency-1',
        'car-cross-tenant',
        '2026-04-01T10:00:00Z',
        '2026-04-08T10:00:00Z',
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('applies Jul/Aug seasonality by default (no opt-in toggle any more)', async () => {
    const prisma = {
      car: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'car-1',
          brand: 'Hyundai',
          model: 'Tucson',
          pricePerDay: new Prisma.Decimal(400),
          vehicleClass: null,
        }),
      },
    };
    const svc = new BookingsService(
      prisma as any, {} as any, {} as any, {} as any, {} as any, {} as any,
    );
    const quote = await svc.getPricingQuote(
      'agency-1', 'car-1', '2026-07-10T10:00:00Z', '2026-07-15T10:00:00Z',
    );
    // 5 days × 480 (+20%) — previously the HTTP quote only surged when
    // ?seasonality=true was passed, so it disagreed with the charge.
    expect(quote.totalPriceMad.toFixed(2)).toBe('2400.00');
    expect(quote.seasonalMultiplier).toBe(1.2);
  });
});

/**
 * PR #9 port — create() prices through the same PricingService as the
 * quote, so the booked total (and the invoice's embedded 20% VAT split)
 * is exactly the quoted total. Before this port create() charged a flat
 * pricePerDay × days while the quote applied discounts/seasonality.
 */
describe('BookingsService.create — quote == booking (rate tiers)', () => {
  function makeCreateHarness(opts: {
    vehicleClass?: string | null;
    rules?: any[];
    withPricing?: boolean;
  } = {}) {
    const car = {
      id: 'car-1',
      agencyId: 'agency-1',
      brand: 'Hyundai',
      model: 'Tucson',
      pricePerDay: new Prisma.Decimal('400.00'),
      vehicleClass: opts.vehicleClass ?? 'ECONOMY',
      documents: [],
    };
    const tx = {
      booking: {
        create: jest.fn((a: any) => ({ id: 'b1', ...a.data })),
        // F3: the create tx takes a per-car advisory lock and re-checks overlap
        // in-tx; findFirst returns null (no conflict) by default.
        findFirst: jest.fn().mockResolvedValue(null),
      },
      invoice: { create: jest.fn((a: any) => ({ id: 'inv-1', ...a.data })) },
      payment: { create: jest.fn((a: any) => ({ id: 'pay-1', ...a.data })) },
      $executeRaw: jest.fn().mockResolvedValue(0),
    };
    const prisma = {
      car: { findFirst: jest.fn().mockResolvedValue(car) },
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'cust-1' }) },
      booking: { findFirst: jest.fn().mockResolvedValue(null) }, // no overlap
      rateRule: { findMany: jest.fn().mockResolvedValue(opts.rules ?? []) },
      $transaction: jest.fn((cb: any) => cb(tx)),
    };
    const services = {
      auditLogs: { log: jest.fn().mockResolvedValue(undefined) },
      webhooks: { trigger: jest.fn().mockResolvedValue(undefined) },
      pdfEngine: {},
      trust: { blockingFlagForCustomer: jest.fn().mockResolvedValue(null) },
      entitlements: {
        assertOperating: jest.fn().mockResolvedValue(undefined),
        assertWithinLimit: jest.fn().mockResolvedValue(undefined),
      },
    };
    const svc = new BookingsService(
      prisma as any,
      services.auditLogs as any,
      services.webhooks as any,
      services.pdfEngine as any,
      services.trust as any,
      services.entitlements as any,
      undefined,
      opts.withPricing === false
        ? undefined
        : new PricingService(prisma as any),
    );
    return { svc, tx, prisma, car };
  }

  const dto = (startDate: string, endDate: string) =>
    ({
      carId: 'car-1',
      customerId: 'cust-1',
      startDate,
      endDate,
    } as any);

  it('create re-checks overlap under the advisory lock and rejects an in-tx race', async () => {
    const { svc, tx } = makeCreateHarness();
    // Fast-path outside check passes (null), but a concurrent booking committed
    // before this tx took the lock -> the in-tx recheck must reject.
    tx.booking.findFirst.mockResolvedValue({ id: 'race-booking' });
    const start = '2026-04-01T10:00:00Z';
    const end = '2026-04-08T10:00:00Z';
    await expect(svc.create('agency-1', dto(start, end), 'actor-1')).rejects.toThrow(/already booked/i);
    // $executeRaw is tagged-template: the first arg is the strings array.
    expect(tx.$executeRaw.mock.calls[0][0].join('')).toContain('pg_advisory_xact_lock');
  });

  it('weekly Apr rental: booking total == quote total, VAT stays inclusive', async () => {
    const { svc, tx } = makeCreateHarness();
    const start = '2026-04-01T10:00:00Z';
    const end = '2026-04-08T10:00:00Z'; // 7 days → weekly -10%
    await svc.create('agency-1', dto(start, end), 'actor-1');
    const booked: Prisma.Decimal = tx.booking.create.mock.calls[0][0].data.totalPrice;
    const quote = await svc.getPricingQuote('agency-1', 'car-1', start, end);
    expect(booked.toFixed(2)).toBe('2520.00'); // 400 × 0.9 × 7
    expect(quote.totalPriceMad.toFixed(2)).toBe(booked.toFixed(2));
    // Invoice: amount == gross total, taxAmount is the embedded 20% slice.
    const invoice = tx.invoice.create.mock.calls[0][0].data;
    expect(invoice.amount.toFixed(2)).toBe('2520.00');
    expect(invoice.taxAmount.toFixed(2)).toBe('420.00'); // 2520 × 20/120
  });

  it('Jul weekly rental: seasonal subtotal then one duration adjustment, quote == booking', async () => {
    const { svc, tx } = makeCreateHarness();
    const start = '2026-07-01T10:00:00Z';
    const end = '2026-07-15T10:00:00Z'; // 14 days
    await svc.create('agency-1', dto(start, end), 'actor-1');
    const booked: Prisma.Decimal = tx.booking.create.mock.calls[0][0].data.totalPrice;
    const quote = await svc.getPricingQuote('agency-1', 'car-1', start, end);
    expect(booked.toFixed(2)).toBe('6048.00'); // 14 × 480 × 0.9
    expect(quote.totalPriceMad.toFixed(2)).toBe(booked.toFixed(2));
  });

  it('season-boundary straddle prices per day in booking and quote alike', async () => {
    const { svc, tx } = makeCreateHarness();
    const start = '2026-06-30T00:00:00Z';
    const end = '2026-07-02T00:00:00Z'; // Jun30 base + Jul1 +20%
    await svc.create('agency-1', dto(start, end), 'actor-1');
    const booked: Prisma.Decimal = tx.booking.create.mock.calls[0][0].data.totalPrice;
    expect(booked.toFixed(2)).toBe('880.00');
    const quote = await svc.getPricingQuote('agency-1', 'car-1', start, end);
    expect(quote.totalPriceMad.toFixed(2)).toBe('880.00');
  });

  it('class-scoped DB rule: matching class gets it, other class falls back to universal default', async () => {
    const suvPeak = {
      id: 'suv-peak',
      name: 'SUV peak',
      kind: 'SEASONAL',
      active: true,
      priority: 0,
      vehicleClass: 'SUV',
      carId: null,
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-08-31T00:00:00.000Z'),
      minDays: null,
      maxDays: null,
      adjustmentType: 'PERCENT',
      adjustmentValue: new Prisma.Decimal(50),
    };
    const start = '2026-08-10T00:00:00Z';
    const end = '2026-08-12T00:00:00Z';

    const suv = makeCreateHarness({ vehicleClass: 'SUV', rules: [suvPeak] });
    await suv.svc.create('agency-1', dto(start, end), 'actor-1');
    expect(
      suv.tx.booking.create.mock.calls[0][0].data.totalPrice.toFixed(2),
    ).toBe('1200.00'); // 600 × 2 via the SUV rule

    const eco = makeCreateHarness({ vehicleClass: 'ECONOMY', rules: [suvPeak] });
    await eco.svc.create('agency-1', dto(start, end), 'actor-1');
    expect(
      eco.tx.booking.create.mock.calls[0][0].data.totalPrice.toFixed(2),
    ).toBe('960.00'); // 480 × 2 via the universal Jul/Aug default fallback
  });

  it('without an injected PricingService (hand-built specs), create still applies founder defaults', async () => {
    const { svc, tx } = makeCreateHarness({ withPricing: false });
    await svc.create(
      'agency-1',
      dto('2026-07-10T10:00:00Z', '2026-07-15T10:00:00Z'),
      'actor-1',
    );
    expect(
      tx.booking.create.mock.calls[0][0].data.totalPrice.toFixed(2),
    ).toBe('2400.00'); // 5 × 480 — defaults, not flat 2000
  });
});

/**
 * F3 regression: approving/creating an overlapping booking must serialize on a
 * per-car advisory lock so the overlap check can't both pass concurrently. The
 * tests assert the lock is taken BEFORE the recheck and that an in-tx conflict
 * (a booking committed after the fast-path check) is rejected. True concurrency
 * needs an integration test; the permanent fix is a DB exclusion constraint.
 */
describe('BookingsService — F3 overlapping-booking advisory lock', () => {
  it('approve takes a per-car advisory lock BEFORE the overlap recheck and rejects a conflict', async () => {
    const booking = {
      id: 'b1',
      agencyId: 'agency-1',
      status: 'REQUESTED',
      carId: 'car-1',
      depositStatus: 'PENDING',
      depositAmount: new Prisma.Decimal(0),
      startDate: new Date('2026-04-01T00:00:00Z'),
      endDate: new Date('2026-04-08T00:00:00Z'),
      car: { pricePerDay: new Prisma.Decimal(400) },
    };
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(0),
      booking: {
        // the in-tx overlap recheck sees a concurrent conflicting booking
        findFirst: jest.fn().mockResolvedValue({ id: 'other' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ ...booking, status: 'APPROVED' }),
      },
      car: { update: jest.fn(), updateMany: jest.fn() },
    };
    const prisma = {
      booking: { findFirst: jest.fn().mockResolvedValue(booking) }, // findOne
      $transaction: jest.fn((cb: any) => cb(tx)),
    };
    const services = {
      auditLogs: { log: jest.fn() },
      webhooks: { trigger: jest.fn() },
      pdfEngine: {},
      trust: {},
      entitlements: {},
    };
    const svc = new BookingsService(
      prisma as any,
      services.auditLogs as any,
      services.webhooks as any,
      services.pdfEngine as any,
      services.trust as any,
      services.entitlements as any,
    );

    await expect(
      svc.updateStatus('agency-1', 'b1', 'APPROVED', 'actor-1'),
    ).rejects.toThrow(/already booked/i);
    // The advisory lock on the car was taken before the overlap recheck.
    // $executeRaw is tagged-template: the first arg is the strings array.
    expect(tx.$executeRaw.mock.calls[0][0].join('')).toContain('pg_advisory_xact_lock');
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.booking.findFirst.mock.invocationCallOrder[0],
    );
  });
});
