import { randomUUID } from 'crypto';
import { AnalyticsService } from '../src/analytics/analytics.service';
import { PaymentsService } from '../src/payments/payments.service';
import { PrismaService } from '../src/prisma/prisma.service';

/** With a real database: the client pays at the desk, in parts, for the rental and an extra. */
describe('Money at the desk (live DB)', () => {
  const prisma = new PrismaService();
  const service = new PaymentsService(prisma, { calculateCarRoi: jest.fn() } as unknown as AnalyticsService, { log: jest.fn() } as never);
  const agencies: string[] = [];
  const users: string[] = [];

  async function rental() {
    const agency = await prisma.agency.create({ data: { name: `Money ${randomUUID()}`, contactEmail: `${randomUUID()}@example.com` } });
    agencies.push(agency.id);
    const boss = await prisma.user.create({ data: { name: 'Boss', email: `${randomUUID()}@example.com`, password: 'not-a-real-hash', role: 'OWNER', agencyId: agency.id } });
    const agent = await prisma.user.create({ data: { name: 'Khadija', email: `${randomUUID()}@example.com`, password: 'not-a-real-hash', role: 'AGENT', agencyId: agency.id } });
    users.push(boss.id, agent.id);
    const car = await prisma.car.create({ data: { agencyId: agency.id, brand: 'Dacia', model: 'Logan', year: 2024, licensePlate: randomUUID().slice(0, 8), pricePerDay: 300 } });
    const customer = await prisma.customer.create({ data: { agencyId: agency.id, firstName: 'Omar', lastName: 'Test', phone: '+212600000000', identityNumber: randomUUID().slice(0, 10) } });
    const booking = await prisma.booking.create({ data: { agencyId: agency.id, carId: car.id, customerId: customer.id, startDate: new Date('2026-12-20'), endDate: new Date('2026-12-24'), totalPrice: 1350, status: 'ACTIVE' } });
    const main = await prisma.invoice.create({ data: { agencyId: agency.id, bookingId: booking.id, amount: 1200, createdAt: new Date('2026-12-20') } });
    const extra = await prisma.invoice.create({ data: { agencyId: agency.id, bookingId: booking.id, amount: 150, label: 'CLEANING', createdAt: new Date('2026-12-24') } });
    // The rights that the guard puts on the person of a request.
    return { agencyId: agency.id, boss: { ...boss, rights: new Set(['payment.verify']) }, agent, bookingId: booking.id, main: main.id, extra: extra.id };
  }
  const status = async (id: string) => (await prisma.invoice.findUniqueOrThrow({ where: { id } })).status;
  const numbers = (m: { total: unknown; paid: unknown; waiting: unknown; left: unknown }) => [m.total, m.paid, m.waiting, m.left].map(Number);

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { userId: { in: users } } });
    for (const id of agencies) {
      await prisma.booking.deleteMany({ where: { agencyId: id } });
      await prisma.agency.delete({ where: { id } });
    }
    await prisma.$disconnect();
  });

  it('pays the oldest bill first, then the extra, and never more than what is left', async () => {
    const r = await rental();
    expect(numbers(await service.forBooking(r.agencyId, r.bookingId))).toEqual([1350, 0, 0, 1350]);
    expect(numbers(await service.receive(r.agencyId, r.boss, r.bookingId, { amount: 500, method: 'CASH' }))).toEqual([1350, 500, 0, 850]);
    expect([await status(r.main), await status(r.extra)]).toEqual(['PARTIAL', 'DUE']);
    await expect(service.receive(r.agencyId, r.boss, r.bookingId, { amount: 850.01, method: 'CASH' })).rejects.toThrow(/850\.00/);
    const end = await service.receive(r.agencyId, r.boss, r.bookingId, { amount: 850, method: 'CARD' });
    expect(numbers(end)).toEqual([1350, 1350, 0, 0]);
    // The person sees what happened at the desk: two payments, not three.
    expect(end.payments.map((p) => Number(p.amount))).toEqual([500, 850]);
    expect([await status(r.main), await status(r.extra)]).toEqual(['PAID', 'PAID']);
  });

  it('four presses at the same moment make one payment', async () => {
    const r = await rental();
    const done = await Promise.allSettled([1, 2, 3, 4].map(() => service.receive(r.agencyId, r.boss, r.bookingId, { amount: 1350, method: 'CASH' })));
    expect(done.filter((d) => d.status === 'fulfilled')).toHaveLength(1);
    expect(numbers(await service.forBooking(r.agencyId, r.bookingId))).toEqual([1350, 1350, 0, 0]);
  });

  it('money taken by an agent waits for the owner, who gets a message, and is not asked for twice', async () => {
    const r = await rental();
    expect((await service.owing(r.agencyId)).items.map((o) => Number(o.left))).toEqual([1350]);
    expect(numbers(await service.receive(r.agencyId, r.agent, r.bookingId, { amount: 1350, method: 'CASH' }))).toEqual([1350, 0, 1350, 0]);
    expect(await status(r.main)).toBe('DUE');
    expect((await service.owing(r.agencyId)).count).toBe(0);
    const [message] = await prisma.notification.findMany({ where: { userId: r.boss.id } });
    expect(message).toMatchObject({ type: 'MONEY_TAKEN', body: '1350 MAD, Omar Test (Khadija)', relatedId: r.bookingId });
    for (const p of await service.findAllPending(r.agencyId)) await service.verify(p.id, r.boss.id, r.agencyId);
    expect(numbers(await service.forBooking(r.agencyId, r.bookingId))).toEqual([1350, 1350, 0, 0]);
  });

  it('a cancelled booking: nothing is left to pay, and the money goes back', async () => {
    const r = await rental();
    await service.receive(r.agencyId, r.boss, r.bookingId, { amount: 500, method: 'CASH' });
    await expect(service.giveBack(r.agencyId, r.boss.id, r.bookingId, { amount: 500, method: 'CASH' })).rejects.toThrow(/Change the price/);
    await prisma.booking.update({ where: { id: r.bookingId }, data: { status: 'CANCELLED' } });
    expect(numbers(await service.forBooking(r.agencyId, r.bookingId))).toEqual([500, 500, 0, 0]);
    await expect(service.giveBack(r.agencyId, r.boss.id, r.bookingId, { amount: 501, method: 'CASH' })).rejects.toThrow(/500\.00/);
    const end = await service.giveBack(r.agencyId, r.boss.id, r.bookingId, { amount: 500, method: 'TRANSFER' });
    expect(numbers(end)).toEqual([0, 0, 0, 0]);
    expect(end.payments.map((p) => [p.type, Number(p.amount)])).toEqual([['INCOME', 500], ['REFUND', 500]]);
  });

  it('another agency sees nothing and changes nothing', async () => {
    const [a, b] = [await rental(), await rental()];
    await expect(service.forBooking(b.agencyId, a.bookingId)).rejects.toThrow(/not found/);
    await expect(service.receive(b.agencyId, b.boss, a.bookingId, { amount: 1, method: 'CASH' })).rejects.toThrow(/not found/);
  });
});
