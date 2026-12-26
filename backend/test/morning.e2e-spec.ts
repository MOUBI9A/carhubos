import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service';
import { MorningService } from '../src/push/morning.service';
import { phoneText } from '../src/push/push-text';
import { RefusalLogsService } from '../src/refusal-logs/refusal-logs.service';
import type { PushService } from '../src/push/push.service';

const DAY = 86_400_000;

/** With a real database: what the phones of a team say at eight in the morning. */
describe('The morning alert (live DB)', () => {
  const prisma = new PrismaService();
  const agencies: string[] = [];
  const people: string[] = [];
  const now = new Date('2031-03-10T07:10:00Z');
  const on = (n: number) => new Date(Date.parse('2031-03-10T10:00:00Z') + n * DAY);

  async function agency(phones: boolean) {
    const { id: agencyId } = await prisma.agency.create({ data: { name: `Morning ${randomUUID()}`, contactEmail: `${randomUUID()}@example.com` } });
    agencies.push(agencyId);
    const team: Record<string, string> = {};
    for (const role of ['OWNER', 'AGENT'] as const) {
      const user = await prisma.user.create({ data: { name: role, email: `${randomUUID()}@example.com`, password: 'not-a-real-hash', role, agencyId, ...(phones ? { pushDevices: { create: { endpoint: `https://example.com/${randomUUID()}`, p256dh: 'x', auth: 'x' } } } : {}) } });
      people.push(user.id);
      team[role] = user.id;
    }
    const car = await prisma.car.create({ data: { agencyId, brand: 'Dacia', model: 'Logan', year: 2024, licensePlate: randomUUID().slice(0, 8), pricePerDay: 300 } });
    const customer = await prisma.customer.create({ data: { agencyId, firstName: 'Omar', lastName: 'Test', phone: '+212600000000', identityNumber: randomUUID().slice(0, 10) } });
    const book = (status: string, from: number, to: number) => prisma.booking.create({ data: { agencyId, carId: car.id, customerId: customer.id, startDate: on(from), endDate: on(to), totalPrice: 900, status } });
    return { agencyId, team, book };
  }

  afterAll(async () => {
    for (const id of agencies) {
      await prisma.booking.deleteMany({ where: { agencyId: id } });
      await prisma.user.deleteMany({ where: { id: { in: people }, agencyId: id } });
      await prisma.agency.delete({ where: { id } });
    }
    await prisma.$disconnect();
  });

  it('counts the day, keeps the money for the owner, and is silent when there is nothing', async () => {
    const busy = await agency(true);
    await busy.book('APPROVED', 0, 3);
    await busy.book('APPROVED', 1, 3);
    await busy.book('ACTIVE', -3, 0);
    await busy.book('OVERDUE', -9, -2);
    const done = await busy.book('COMPLETED', -20, -15);
    await prisma.invoice.create({ data: { agencyId: busy.agencyId, bookingId: done.id, amount: 900 } });
    const quiet = await agency(true);
    await quiet.book('APPROVED', 5, 6);
    const noPhone = await agency(false);
    await noPhone.book('APPROVED', 0, 1);

    const send = jest.fn().mockResolvedValue(1);
    await new MorningService(prisma, { send } as unknown as PushService, new RefusalLogsService(prisma)).daily(now);
    const said = new Map<string, { title: string; body: string; url: string }>(send.mock.calls.flatMap(([ids, message]) => ids.map((id: string) => [id, JSON.parse(phoneText(message, 'fr'))])));
    expect(said.get(busy.team.OWNER)).toMatchObject({ title: 'Votre journée', body: '1 départ, 1 retour, 1 voiture en retard, 1 client doit payer', url: '/' });
    expect(said.get(busy.team.AGENT)?.body).toBe('1 départ, 1 retour, 1 voiture en retard');
    expect([quiet.team.OWNER, noPhone.team.OWNER].some((id) => said.has(id))).toBe(false);
  });
});
