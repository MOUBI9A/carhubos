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

/** R-03: cron logs must not carry the plate or the customer first name. */
describe('AutomationsService cron logs — redaction (R-03)', () => {
  function makeCronService(prisma: any, twilio: any = {}, notifications: any = {}, engine: any = { runTrigger: jest.fn().mockResolvedValue(undefined) }) {
    const svc = new AutomationsService(
      prisma as any,
      twilio as any,
      notifications as any,
      {} as any,
      engine as any,
    );
    const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    (svc as any).logger = logger;
    return { svc, logger };
  }

  it('document-expiry log uses the car id, never the license plate', async () => {
    const doc = {
      id: 'doc-1',
      type: 'INSURANCE',
      expiryDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      car: {
        id: 'car-99',
        licensePlate: 'SECRET-PLATE-999',
        brand: 'Dacia',
        model: 'Duster',
        agencyId: 'agency-a',
        agency: { id: 'agency-a', businessPhone: '' },
      },
    };
    const prisma = {
      carDocument: { findMany: jest.fn().mockResolvedValue([doc]) },
      task: { findFirst: jest.fn().mockResolvedValue({ id: 'task-1' }) },
    };
    const { svc, logger } = makeCronService(prisma);

    await svc.handleDocumentExpiryChecks();

    const logged = [...logger.warn.mock.calls, ...logger.log.mock.calls]
      .map((c: any[]) => String(c[0]))
      .join('\n');
    expect(logged).toContain('car-99');
    expect(logged).not.toContain('SECRET-PLATE-999');
  });

  it('overdue-return log uses the customer id, never the first name', async () => {
    const booking = {
      id: 'booking-7',
      customerId: 'customer-42',
      agencyId: 'agency-a',
      endDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
      customer: {
        id: 'customer-42',
        firstName: 'SecretFirstName',
        lastName: 'SecretLastName',
        phone: '+212' + '612345678',
      },
      car: { licensePlate: 'SECRET-PLATE-999', brand: 'Dacia', model: 'Duster' },
    };
    const prisma = {
      booking: {
        findMany: jest.fn().mockResolvedValue([booking]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      task: { create: jest.fn().mockResolvedValue({ id: 'task-2' }) },
    };
    const twilio = { sendWhatsAppMessage: jest.fn().mockResolvedValue({ success: true }) };
    const notifications = {
      getWhatsAppLink: jest.fn().mockResolvedValue('https://wa.me/?text=hello%20world'),
    };
    const { svc, logger } = makeCronService(prisma, twilio, notifications);

    await svc.handleOverdueReturns();

    const logged = logger.error.mock.calls.map((c: any[]) => String(c[0])).join('\n');
    expect(logged).toContain('customer-42');
    expect(logged).not.toContain('SecretFirstName');
    expect(logged).not.toContain('SECRET-PLATE-999');
  });
});
