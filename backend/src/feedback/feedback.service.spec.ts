import { BadRequestException } from '@nestjs/common';
import { FeedbackService } from './feedback.service';

const db = () => ({
  feedback: { create: jest.fn().mockResolvedValue({ id: 'f1' }), count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn() },
  user: { findMany: jest.fn().mockResolvedValue([{ id: 'root' }]) },
  notification: { createMany: jest.fn().mockResolvedValue({}) },
  pageOpen: { upsert: jest.fn().mockResolvedValue({}), groupBy: jest.fn().mockResolvedValue([]) },
  agency: { count: jest.fn().mockResolvedValue(0) },
});

describe('Tell us what is hard', () => {
  it('keeps the words, the kind of page and who wrote, and rings the bell of the admin', async () => {
    const prisma = db();
    const svc = new FeedbackService(prisma as any);
    await expect(svc.write({ id: 'u1', agencyId: 'a1', role: 'OWNER' }, '  I cannot find the invoices  ', '/dashboard/fleet/66f06fea-0d8b')).resolves.toEqual({ sent: true });
    expect(prisma.feedback.create.mock.calls[0][0].data).toEqual({ text: 'I cannot find the invoices', page: '/dashboard/fleet/…', role: 'OWNER', demo: false, userId: 'u1', agencyId: 'a1' });
    expect(prisma.notification.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'root', type: 'FEEDBACK' });
  });

  it('refuses an empty message and cuts a very long one', async () => {
    const prisma = db();
    const svc = new FeedbackService(prisma as any);
    await expect(svc.write({ id: 'u1' }, '  a ', '/dashboard')).rejects.toBeInstanceOf(BadRequestException);
    await svc.write({ id: 'u1' }, 'x'.repeat(5000), '/dashboard');
    expect(prisma.feedback.create.mock.calls[0][0].data.text).toHaveLength(1000);
  });

  it('takes a message from the demo without a name, and only a few each day', async () => {
    const prisma = db();
    const svc = new FeedbackService(prisma as any);
    await svc.write({ id: 'demo-user', agencyId: 'demo', role: 'OWNER', demo: true }, 'Nice, but slow', '/dashboard');
    expect(prisma.feedback.create.mock.calls[0][0].data).toMatchObject({ demo: true, userId: null });
    prisma.feedback.count.mockResolvedValue(40);
    await expect(svc.write({ id: 'demo-user', demo: true }, 'One more', '/dashboard')).resolves.toEqual({ sent: true });
    expect(prisma.feedback.create).toHaveBeenCalledTimes(1);
  });
});

describe('How often a page is opened', () => {
  it('adds one to the number of the day, for pages we know only', async () => {
    const prisma = db();
    const svc = new FeedbackService(prisma as any);
    await svc.opened('/dashboard/customers/42');
    await svc.opened('/sign/secret');
    expect(prisma.pageOpen.upsert).toHaveBeenCalledTimes(1);
    const call = prisma.pageOpen.upsert.mock.calls[0][0];
    expect(call.where.day_place.place).toBe('/dashboard/customers/…');
    expect(call.where.day_place.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify(call)).not.toMatch(/user|agency/i);
  });

  it('gives the steps of a new agency and the pages most used', async () => {
    const prisma = db();
    prisma.pageOpen.groupBy.mockResolvedValue([
      { place: '/landing', _sum: { opens: 120 } },
      { place: '/signup', _sum: { opens: 30 } },
      { place: '/dashboard/bookings', _sum: { opens: 80 } },
      { place: '/dashboard', _sum: { opens: 95 } },
      { place: '/cars', _sum: { opens: 12 } },
    ]);
    prisma.agency.count.mockResolvedValueOnce(6).mockResolvedValueOnce(5).mockResolvedValueOnce(4).mockResolvedValueOnce(3).mockResolvedValueOnce(2);
    const out = await new FeedbackService(prisma as any).usage(new Date('2027-01-15T10:00:00Z'));
    expect(out.steps.map((s) => [s.key, s.count])).toEqual([['landing', 120], ['demo', 0], ['signup', 30], ['made', 6], ['verified', 5], ['ready', 4], ['car', 3], ['booking', 2]]);
    expect(out.pages).toEqual([{ place: '/dashboard', count: 95 }, { place: '/dashboard/bookings', count: 80 }]);
    expect(out.market.cars).toBe(12);
  });
});
