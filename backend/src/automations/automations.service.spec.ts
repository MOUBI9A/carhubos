import { NotFoundException } from '@nestjs/common';
import { AutomationsService } from './automations.service';

/**
 * Tenant-boundary coverage for the AutomationRule CRUD (N4).
 *
 * Every read/write is scoped by the caller's agencyId (from the JWT, never the
 * body), so agency A can never see or mutate agency B's rule — a cross-tenant id
 * makes updateMany/deleteMany affect 0 rows and becomes a 404, never a write onto
 * another tenant's row (CLAUDE.md §5.1). Only prisma is exercised here; the cron
 * dependencies (twilio/notifications/trust) aren't touched by CRUD, so they're
 * stubbed.
 */
describe('AutomationsService — rule CRUD tenant boundary (N4)', () => {
  const AGENCY_A = 'agency-aaaa';
  const AGENCY_B = 'agency-bbbb';

  function makeService(automationRule: any) {
    const prisma = { automationRule };
    return new AutomationsService(
      prisma as any,
      {} as any, // twilio
      {} as any, // notifications
      {} as any, // trust
      {} as any, // automation engine (unused by CRUD)
    );
  }

  it('findAll scopes by the caller agencyId', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const svc = makeService({ findMany });

    await svc.findAll(AGENCY_A);

    expect(findMany.mock.calls[0][0].where).toEqual({ agencyId: AGENCY_A });
  });

  it('create stamps agencyId from the caller (never the body) and defaults config/isActive', async () => {
    const create = jest.fn((args: any) => Promise.resolve(args.data));
    const svc = makeService({ create });

    await svc.create(AGENCY_A, {
      name: 'Fuel penalty',
      trigger: 'VEHICLE_RETURNED',
      action: 'NOTIFY_OWNER',
    });

    const data = create.mock.calls[0][0].data;
    expect(data.agencyId).toBe(AGENCY_A);
    expect(data.config).toBe('{}');
    expect(data.isActive).toBe(true);
  });

  it('update 404s a cross-tenant rule and never re-reads it (updateMany scoped by { id, agencyId })', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const findFirst = jest.fn();
    const svc = makeService({ updateMany, findFirst });

    await expect(
      svc.update(AGENCY_B, 'rule-in-A', { isActive: false } as any),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(updateMany.mock.calls[0][0].where).toEqual({
      id: 'rule-in-A',
      agencyId: AGENCY_B,
    });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('remove 404s a cross-tenant rule (deleteMany scoped by { id, agencyId })', async () => {
    const deleteMany = jest.fn().mockResolvedValue({ count: 0 });
    const svc = makeService({ deleteMany });

    await expect(svc.remove(AGENCY_B, 'rule-in-A')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    expect(deleteMany.mock.calls[0][0].where).toEqual({
      id: 'rule-in-A',
      agencyId: AGENCY_B,
    });
  });
});

describe('AutomationsService — always-on checks', () => {
  const agencyId = 'agency-aaaa';
  const day = (n: number) => new Date(Date.now() + n * 86_400_000);

  function setup(bookings: any[], documents: any[] = [], openTask: any = null) {
    const prisma = {
      booking: {
        findMany: jest.fn().mockResolvedValue(bookings),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      carDocument: { findMany: jest.fn().mockResolvedValue(documents) },
      task: { create: jest.fn(), findFirst: jest.fn().mockResolvedValue(openTask) },
    };
    const twilio = { sendWhatsAppMessage: jest.fn() };
    const notifications = { getWhatsAppLink: jest.fn().mockResolvedValue('https://wa.me/1?text=hello') };
    const engine = { runTrigger: jest.fn() };
    const svc = new AutomationsService(
      prisma as any, twilio as any, notifications as any, {} as any, engine as any,
    );
    return { svc, prisma, twilio, engine };
  }

  const booking = (id: string, endDate: Date) => ({
    id, agencyId, endDate,
    customer: { firstName: 'Sara', lastName: 'B', phone: '+212600000000' },
    car: { brand: 'Kia', model: 'Picanto', licensePlate: '1-A-1' },
  });

  it('marks a car late from the day after its last day, not on the last day itself', async () => {
    const { svc, prisma } = setup([booking('yesterday', day(-1)), booking('today', new Date(Date.now() - 1000))]);

    await svc.catchUp(agencyId);

    expect(prisma.booking.findMany.mock.calls[0][0].where).toMatchObject({ agencyId, status: 'ACTIVE' });
    expect(prisma.booking.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.booking.updateMany.mock.calls[0][0].where.id).toBe('yesterday');
    expect(prisma.task.create.mock.calls[0][0].data).toMatchObject({ agencyId, priority: 'URGENT' });
  });

  it('checks an agency at most once every ten minutes', async () => {
    const { svc, prisma } = setup([]);
    await svc.catchUp(agencyId);
    await svc.catchUp(agencyId);
    expect(prisma.booking.findMany).toHaveBeenCalledTimes(1);
  });

  it('reminds about papers once, and sends no second message', async () => {
    const paper = {
      type: 'INSURANCE', expiryDate: day(3),
      car: { agencyId, brand: 'Kia', model: 'Picanto', licensePlate: '1-A-1', agency: { businessPhone: '+212600000000' } },
    };
    const first = setup([], [paper]);
    await first.svc.catchUp(agencyId);
    expect(first.prisma.task.create.mock.calls[0][0].data.title).toBe('Renouveler l’assurance : 1-A-1');
    expect(first.twilio.sendWhatsAppMessage).toHaveBeenCalledTimes(1);

    const again = setup([], [paper], { id: 'done-last-week' });
    await again.svc.catchUp(agencyId);
    expect(again.prisma.task.create).not.toHaveBeenCalled();
    expect(again.twilio.sendWhatsAppMessage).not.toHaveBeenCalled();
  });

  it('never stops a page from opening', async () => {
    const { svc, prisma } = setup([]);
    prisma.booking.findMany.mockRejectedValue(new Error('db down'));
    await expect(svc.catchUp(agencyId)).resolves.toBeUndefined();
  });
});
