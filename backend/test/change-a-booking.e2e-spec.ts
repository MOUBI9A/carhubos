import { randomUUID } from 'crypto';
import type { AnalyticsService } from '../src/analytics/analytics.service';
import type { AuditLogsService } from '../src/audit-logs/audit-logs.service';
import { ChangesService } from '../src/bookings/changes.service';
import { ContractsService } from '../src/contracts/contracts.service';
import { PricesService } from '../src/prices/prices.service';
import { PrismaService } from '../src/prisma/prisma.service';
import type { WebhooksService } from '../src/webhooks/webhooks.service';

const DAY = 86_400_000;
const on = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const date = (n: number) => new Date(`${on(n)}T00:00:00.000Z`);

/** With a real database: the client calls and wants other days, another car or another price. */
describe('Change a booking (live DB)', () => {
  const prisma = new PrismaService();
  const audit = { log: jest.fn() } as unknown as AuditLogsService;
  const contracts = new ContractsService(prisma, {} as never, audit, { get: () => 'https://www.carhub.codes' } as never);
  const service = new ChangesService(prisma, audit, new PricesService(prisma, audit), contracts, { trigger: jest.fn() } as unknown as WebhooksService, { calculateCarRoi: jest.fn() } as unknown as AnalyticsService);
  const agencies: string[] = [];
  const people: string[] = [];

  async function rental({ status = 'APPROVED', from = 10, to = 14, paid = 0, seat = false } = {}) {
    const agency = await prisma.agency.create({ data: { name: `Change ${randomUUID()}`, contactEmail: `${randomUUID()}@example.com`, prices: { extras: { CHILD_SEAT: { price: 30, per: 'DAY' } } } } });
    agencies.push(agency.id);
    const agencyId = agency.id;
    const car = (pricePerDay: number) => prisma.car.create({ data: { agencyId, brand: 'Dacia', model: `Logan ${pricePerDay}`, year: 2024, licensePlate: randomUUID().slice(0, 8), pricePerDay } });
    const small = await car(300);
    const big = await car(500);
    const customer = await prisma.customer.create({ data: { agencyId, firstName: 'Omar', lastName: 'Test', phone: '+212600000000', identityNumber: randomUUID().slice(0, 10) } });
    const days = to - from;
    const booking = await prisma.booking.create({ data: { agencyId, carId: small.id, customerId: customer.id, startDate: date(from), endDate: date(to), totalPrice: days * (seat ? 330 : 300), status } });
    const bill = await prisma.invoice.create({ data: { agencyId, bookingId: booking.id, amount: days * 300, status: paid ? 'PARTIAL' : 'DUE' } });
    if (paid) await prisma.payment.create({ data: { invoiceId: bill.id, amount: paid, status: 'VERIFIED', method: 'CASH' } });
    if (seat) {
      const i = await prisma.invoice.create({ data: { agencyId, bookingId: booking.id, amount: days * 30, label: 'CHILD_SEAT' } });
      await prisma.bookingExtra.create({ data: { agencyId, bookingId: booking.id, invoiceId: i.id, kind: 'CHILD_SEAT', amount: days * 30 } });
    }
    return { agencyId, id: booking.id, small, big, customer, bill };
  }
  const read = async (id: string) => {
    const b = await prisma.booking.findUniqueOrThrow({ where: { id }, include: { invoices: { orderBy: { createdAt: 'asc' } }, extras: true } });
    return { carId: b.carId, from: b.startDate.toISOString().slice(0, 10), to: b.endDate.toISOString().slice(0, 10), total: Number(b.totalPrice), status: b.status, bills: b.invoices.map((i) => [Number(i.amount), i.status]), sum: b.invoices.reduce((n, i) => n + Number(i.amount), 0) };
  };

  afterAll(async () => {
    for (const id of agencies) {
      await prisma.booking.deleteMany({ where: { agencyId: id } });
      await prisma.agency.delete({ where: { id } });
    }
    await prisma.user.deleteMany({ where: { id: { in: people } } });
    await prisma.$disconnect();
  });

  it('shows the new price first and saves nothing', async () => {
    const r = await rental({ seat: true });
    const look = await service.look(r.agencyId, r.id, { endDate: on(16) });
    expect([look.free, look.days, ...[look.before, look.rental, look.total].map(Number)]).toEqual([true, 6, 1320, 1800, 1980]);
    expect((await read(r.id)).total).toBe(1320);
  });

  it('moves the days: the rental and what is paid per day follow, the bill too', async () => {
    const r = await rental({ seat: true });
    await service.change(r.agencyId, r.id, { startDate: on(11), endDate: on(17) }, 'boss');
    expect(await read(r.id)).toEqual({ carId: r.small.id, from: on(11), to: on(17), total: 1980, status: 'APPROVED', bills: [[1800, 'DUE'], [180, 'DUE']], sum: 1980 });
    expect(Number((await prisma.invoice.findUniqueOrThrow({ where: { id: r.bill.id } })).taxAmount)).toBe(300);
  });

  it('a bigger car costs the price of the bigger car, or the price the owner writes', async () => {
    const r = await rental();
    await service.change(r.agencyId, r.id, { carId: r.big.id }, 'boss');
    expect(await read(r.id)).toMatchObject({ carId: r.big.id, total: 2000, bills: [[2000, 'DUE']] });
    await service.change(r.agencyId, r.id, { price: 1500 }, 'boss');
    expect(await read(r.id)).toMatchObject({ carId: r.big.id, total: 1500, bills: [[1500, 'DUE']] });
  });

  it('money that the client gave stays on the bill', async () => {
    const r = await rental({ paid: 900 });
    await expect(service.change(r.agencyId, r.id, { endDate: on(12) }, 'boss')).rejects.toMatchObject({ response: { code: 'ALREADY_PAID', paid: 900 } });
    await service.change(r.agencyId, r.id, { endDate: on(13) }, 'boss');
    expect(await read(r.id)).toMatchObject({ total: 900, bills: [[900, 'PAID']] });
    await service.change(r.agencyId, r.id, { endDate: on(15) }, 'boss');
    expect(await read(r.id)).toMatchObject({ total: 1500, bills: [[1500, 'PARTIAL']] });
  });

  it('gives the difference back when the owner says how, and only real money', async () => {
    const r = await rental({ paid: 900 });
    const boss = (await prisma.user.create({ data: { name: 'Boss', email: `${randomUUID()}@example.com`, password: 'not-a-real-hash', role: 'OWNER' } })).id;
    people.push(boss);
    const look = await service.look(r.agencyId, r.id, { endDate: on(12) });
    expect([look.rental, look.paid].map(Number)).toEqual([600, 900]);
    await service.change(r.agencyId, r.id, { endDate: on(12), giveBack: 'CASH' }, boss);
    expect(await read(r.id)).toMatchObject({ total: 600, bills: [[600, 'PAID']] });
    expect((await prisma.payment.findMany({ where: { invoiceId: r.bill.id, type: 'REFUND' } })).map((p) => Number(p.amount))).toEqual([300]);
    const waiting = await rental({ paid: 100 });
    await prisma.payment.create({ data: { invoiceId: waiting.bill.id, amount: 1100, status: 'PENDING', method: 'CASH' } });
    await expect(service.change(waiting.agencyId, waiting.id, { price: 900, giveBack: 'CASH' }, boss)).rejects.toMatchObject({ response: { code: 'CHECK_FIRST' } });
    expect(await prisma.payment.count({ where: { invoiceId: waiting.bill.id } })).toBe(2);
  });

  it('while the client has the car, only the last day and the price change', async () => {
    const r = await rental({ status: 'OVERDUE', from: -5, to: -1 });
    await expect(service.change(r.agencyId, r.id, { startDate: on(-4) }, 'boss')).rejects.toThrow(/already left/);
    await expect(service.change(r.agencyId, r.id, { carId: r.big.id }, 'boss')).rejects.toThrow(/already left/);
    await expect(service.change(r.agencyId, r.id, { endDate: on(-3) }, 'boss')).rejects.toThrow(/past/);
    await prisma.extensionRequest.create({ data: { agencyId: r.agencyId, bookingId: r.id, oldEndDate: date(-1), newEndDate: date(2), extraPrice: 900 } });
    await service.change(r.agencyId, r.id, { endDate: on(2) }, 'boss');
    expect(await read(r.id)).toMatchObject({ to: on(2), total: 2100, status: 'ACTIVE', sum: 2100 });
    expect(await prisma.extensionRequest.findFirst({ where: { bookingId: r.id } })).toMatchObject({ status: 'ACCEPTED' });
  });

  it('two clients never get the same car on the same day', async () => {
    const r = await rental();
    await prisma.booking.create({ data: { agencyId: r.agencyId, carId: r.small.id, customerId: r.customer.id, startDate: date(16), endDate: date(18), totalPrice: 600, status: 'APPROVED' } });
    expect((await service.look(r.agencyId, r.id, { endDate: on(17) })).free).toBe(false);
    await expect(service.change(r.agencyId, r.id, { endDate: on(17) }, 'boss')).rejects.toMatchObject({ response: { code: 'CAR_TAKEN' } });
    // The other one leaves on the day this one comes back.
    await service.change(r.agencyId, r.id, { endDate: on(16) }, 'boss');
    expect((await read(r.id)).to).toBe(on(16));
  });

  it('a signed contract is kept, and its link asks for a new signature', async () => {
    const r = await rental();
    const first = await contracts.open(r.agencyId, r.id);
    const token = first.link!.split('/').pop()!;
    await contracts.signByLink(token, `data:image/png;base64,${'A'.repeat(400)}`, 'Omar Test');
    expect(await service.change(r.agencyId, r.id, { endDate: on(15) }, 'boss')).toEqual({ signAgain: true });
    const now = await contracts.byLink(token);
    expect(now.status).toBe('SENT');
    expect(JSON.stringify(now.data)).toMatch(/1[\s\u202f]?500 MAD/);
    expect(await prisma.contract.findUnique({ where: { id: first.id } })).toMatchObject({ status: 'REPLACED', token: null });
    expect((await contracts.open(r.agencyId, r.id)).status).toBe('SENT');
  });

  it('a finished rental and the booking of another agency cannot be changed', async () => {
    const r = await rental({ status: 'COMPLETED' });
    await expect(service.change(r.agencyId, r.id, { price: 100 }, 'boss')).rejects.toThrow(/finished/);
    const other = await rental();
    await expect(service.change(r.agencyId, other.id, { price: 100 }, 'boss')).rejects.toThrow(/not found/i);
    await expect(service.change(other.agencyId, other.id, { carId: r.big.id }, 'boss')).rejects.toThrow(/Car not found/);
  });
});
