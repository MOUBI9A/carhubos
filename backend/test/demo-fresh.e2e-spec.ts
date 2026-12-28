import { randomUUID } from 'crypto';
import { DemoService } from '../src/automations/demo.service';
import { dayKey, shiftDay } from '../src/analytics/day';
import { PrismaService } from '../src/prisma/prisma.service';

/** With a real database: the dates of an example agency follow the calendar, a real agency is never touched. */
describe('Example agencies stay on today (live DB)', () => {
  const prisma = new PrismaService();
  const day = (key: string) => new Date(`${key}T00:00:00Z`);
  const today = dayKey(new Date());
  const ids: string[] = [];

  async function agency(isDemo: boolean, demoDay: Date | null) {
    const a = await prisma.agency.create({ data: { name: `Demo test ${randomUUID()}`, contactEmail: `${randomUUID()}@example.com`, isDemo, demoDay } });
    ids.push(a.id);
    const car = await prisma.car.create({ data: { agencyId: a.id, brand: 'Dacia', model: 'Logan', year: 2024, licensePlate: randomUUID().slice(0, 8), pricePerDay: 300 } });
    await prisma.carDocument.create({ data: { carId: car.id, type: 'INSURANCE', expiryDate: day('2027-03-01') } });
    const customer = await prisma.customer.create({ data: { agencyId: a.id, firstName: 'Test', lastName: 'Client', phone: '+212600000000', identityType: 'CIN', identityNumber: randomUUID().slice(0, 10) } });
    const booking = await prisma.booking.create({ data: { agencyId: a.id, carId: car.id, customerId: customer.id, startDate: day('2026-12-20'), endDate: day('2026-12-24'), totalPrice: 1200, status: 'ACTIVE' } });
    return { id: a.id, bookingId: booking.id, carId: car.id };
  }

  afterAll(async () => {
    for (const id of ids) {
      await prisma.booking.deleteMany({ where: { agencyId: id } });
      await prisma.customer.deleteMany({ where: { agencyId: id } });
      await prisma.carDocument.deleteMany({ where: { car: { agencyId: id } } });
      await prisma.car.deleteMany({ where: { agencyId: id } });
      await prisma.agency.delete({ where: { id } });
    }
    await prisma.$disconnect();
  });

  it('moves the example by the days that passed, once, and nothing else', async () => {
    const demo = await agency(true, day(shiftDay(today, -5)));
    const real = await agency(false, null);
    const service = new DemoService(prisma);

    // Four visitors at the same moment.
    const moved = await Promise.all([1, 2, 3, 4].map(() => service.fresh(demo.id)));
    expect(moved.reduce((a, b) => a + b, 0)).toBe(1);
    expect(await service.fresh(real.id)).toBe(0);

    const a = await prisma.booking.findUniqueOrThrow({ where: { id: demo.bookingId } });
    expect([a.startDate, a.endDate, a.leftAt]).toEqual([day('2026-12-25'), day('2026-12-29'), null]);
    const paper = await prisma.carDocument.findFirstOrThrow({ where: { carId: demo.carId } });
    expect(paper.expiryDate).toEqual(day('2027-03-06'));
    const b = await prisma.booking.findUniqueOrThrow({ where: { id: real.bookingId } });
    expect([b.startDate, b.endDate]).toEqual([day('2026-12-20'), day('2026-12-24')]);
  });
});
