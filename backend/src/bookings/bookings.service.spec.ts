import { BookingsService } from './bookings.service';
import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { NO_RULES } from '../prices/price-rules';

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
    $queryRaw: jest.fn().mockResolvedValue([]), // the locks: nobody else is here
    booking: {
      findFirst: jest.fn().mockResolvedValue(null), // no conflicting booking
      update: jest.fn().mockResolvedValue({ id: 'b1', status: 'COMPLETED' }),
    },
    invoice: {
      findFirst: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'inv-late' }),
    },
    bookingExtra: { create: jest.fn(({ data }: any) => Promise.resolve({ id: 'extra-1', ...data })) },
    payment: {
      create: jest.fn().mockResolvedValue({ id: 'pay-late' }),
    },
    car: { update: jest.fn(), updateMany: jest.fn() },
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
    startDate: new Date(FIXED_NOW - (daysAgo + 5) * 86_400_000),
    kmOut: null as number | null,
    car: { pricePerDay: new Prisma.Decimal(300), mileage: 40_000 },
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
    tx.invoice.findFirst.mockResolvedValue({ id: 'inv-1' });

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

    // Its own open bill of 3 days at 300 MAD, so the rental that is already paid stays paid.
    // No payment is written: nothing came yet.
    expect(tx.payment.create).not.toHaveBeenCalled();
    expect(tx.invoice.create.mock.calls[0][0].data.amount.toNumber()).toBe(900);
    expect(tx.invoice.create.mock.calls[0][0].data).toMatchObject({ label: 'LATE', status: 'DUE', bookingId: 'b1' });
    expect(tx.bookingExtra.create.mock.calls[0][0].data).toMatchObject({ kind: 'LATE', label: '3' });

    // A LATE_FEE_CHARGE audit entry is written alongside the standard one.
    const auditActions = services.auditLogs.log.mock.calls.map((c) => c[2]);
    expect(auditActions).toContain('LATE_FEE_CHARGE');
    expect(auditActions).toContain('UPDATE_BOOKING_STATUS');
  });

  it('charges the late days once when two people press the button together', async () => {
    const tx = makeTx() as any;
    // The colleague was first: under the lock the rental is already closed.
    tx.$queryRaw = jest.fn().mockResolvedValue([{ status: 'COMPLETED' }]);
    tx.booking.findUniqueOrThrow = jest.fn().mockResolvedValue({ id: 'b1', status: 'COMPLETED' });
    const services = makeServices();
    const svc = new BookingsService(makePrisma(tx) as any, services.auditLogs as any, services.webhooks as any, services.pdfEngine as any, services.trust as any, services.entitlements as any);
    jest.spyOn(svc, 'findOne').mockResolvedValue(makeOverdueBooking(3) as any);

    await expect(svc.updateStatus('agency-1', 'b1', 'COMPLETED', 'actor-1')).resolves.toMatchObject({ status: 'COMPLETED' });
    expect(tx.invoice.create).not.toHaveBeenCalled();
    expect(tx.booking.update).not.toHaveBeenCalled();
    expect(services.auditLogs.log).not.toHaveBeenCalled();
    expect(services.webhooks.trigger).not.toHaveBeenCalled();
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

describe('BookingsService.updateStatus: kilometers', () => {
  function desk(prices: object) {
    const tx = makeTx();
    tx.invoice.findFirst.mockResolvedValue({ id: 'inv-1' });
    const s = makeServices();
    const svc = new BookingsService(
      makePrisma(tx) as any, s.auditLogs as any, s.webhooks as any, s.pdfEngine as any, s.trust as any, s.entitlements as any,
      undefined, { rules: jest.fn().mockResolvedValue({ ...NO_RULES, ...prices }) } as any,
    );
    // 5 days, left with 40 000 km.
    const start = new Date('2026-07-15T00:00:00Z');
    jest.spyOn(svc, 'findOne').mockResolvedValue({ ...makeOverdueBooking(0), status: 'ACTIVE', startDate: start, endDate: new Date('2026-07-20T00:00:00Z'), kmOut: 40_000 } as any);
    return { tx, svc };
  }

  it('bills only the kilometers over the limit, and the car keeps the new number', async () => {
    const { tx, svc } = desk({ kmPerDay: 200, kmPrice: 2 });
    await svc.updateStatus('agency-1', 'b1', 'COMPLETED', 'actor-1', { km: 41_100, fuel: 8 });
    expect(tx.car.update).toHaveBeenCalledWith({ where: { id: 'car-1' }, data: { mileage: 41_100 } });
    expect(tx.booking.update.mock.calls[0][0].data).toMatchObject({ status: 'COMPLETED', kmIn: 41_100, fuelIn: 8 });
    const extra = tx.bookingExtra.create.mock.calls[0][0].data;
    expect(extra).toMatchObject({ kind: 'KM', label: '100' });
    expect(Number(extra.amount)).toBe(200);
  });

  it('bills nothing when the agency offers these kilometers', async () => {
    const { tx, svc } = desk({ kmPerDay: 200, kmPrice: 2 });
    await svc.updateStatus('agency-1', 'b1', 'COMPLETED', 'actor-1', { km: 41_100, chargeKm: false });
    expect(tx.bookingExtra.create).not.toHaveBeenCalled();
  });

  it('refuses a car that comes back with fewer kilometers', async () => {
    const { svc } = desk({});
    await expect(svc.updateStatus('agency-1', 'b1', 'COMPLETED', 'actor-1', { km: 39_000 })).rejects.toThrow('40000');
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
    // A late car is still out, so it stays visible whatever its planned last day was.
    expect(where.OR).toEqual([{ endDate: { gte: new Date(from) } }, { status: 'OVERDUE' }]);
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

describe('BookingsService.getPricingQuote', () => {
  it('uses the rules of the agency', async () => {
    const prisma = {
      car: { findFirst: jest.fn().mockResolvedValue({ id: 'car-1', brand: 'Hyundai', model: 'Tucson', pricePerDay: new Prisma.Decimal(400) }) },
    };
    const svc = new BookingsService(
      prisma as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      undefined, { rules: jest.fn().mockResolvedValue({ ...NO_RULES, weekOff: 10 }) } as any,
    );
    const price = await svc.getPricingQuote('agency-1', 'car-1', '2026-04-01', '2026-04-08');
    expect(price).toMatchObject({ carId: 'car-1', days: 7, base: 2800, off: 10, total: 2520 });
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
});

describe('BookingsService.updateStatus: the deposit when the car leaves', () => {
  const leave = async (desk: object) => {
    const tx = makeTx() as any;
    tx.booking.findFirst = jest.fn().mockResolvedValue(null);
    const s = makeServices();
    const svc = new BookingsService(makePrisma(tx) as any, s.auditLogs as any, s.webhooks as any, s.pdfEngine as any, s.trust as any, s.entitlements as any);
    jest.spyOn(svc, 'findOne').mockResolvedValue({ ...makeOverdueBooking(0), status: 'APPROVED', depositStatus: 'PENDING', depositAmount: { gt: () => true }, kmOut: 45_200, fuelOut: 6 } as any);
    await svc.updateStatus('agency-1', 'b1', 'ACTIVE', 'actor-1', desk);
    return tx.booking.update.mock.calls[0][0].data;
  };

  it('is never "received" by itself', async () => {
    expect((await leave({})).depositStatus).toBeUndefined();
    expect((await leave({ depositReceived: true })).depositStatus).toBe('HELD');
  });

  it('keeps the kilometers and the fuel of the contract when nothing new is written', async () => {
    expect(await leave({})).toMatchObject({ kmOut: 45_200, fuelOut: 6 });
    expect(await leave({ km: 45_210, fuel: 8 })).toMatchObject({ kmOut: 45_210, fuelOut: 8 });
  });
});

describe('BookingsService.updateStatus: the car of a cancelled booking', () => {
  const cancel = async (from: string) => {
    const tx = makeTx() as any;
    tx.invoice.updateMany = jest.fn();
    const s = makeServices();
    const svc = new BookingsService(makePrisma(tx) as any, s.auditLogs as any, s.webhooks as any, s.pdfEngine as any, s.trust as any, s.entitlements as any);
    jest.spyOn(svc, 'findOne').mockResolvedValue({ ...makeOverdueBooking(0), status: from } as any);
    await svc.updateStatus('agency-1', 'b1', 'CANCELLED', 'actor-1');
    return tx.car.updateMany;
  };

  it('stays "out" when another client drives it today', async () => {
    expect(await cancel('REQUESTED')).not.toHaveBeenCalled();
    expect(await cancel('APPROVED')).not.toHaveBeenCalled();
  });

  it('is free again when it was out with this rental', async () => {
    expect(await cancel('OVERDUE')).toHaveBeenCalledWith({ where: { id: 'car-1', status: 'RENTED' }, data: { status: 'AVAILABLE' } });
  });
});
