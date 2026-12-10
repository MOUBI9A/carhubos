process.env.IDENTITY_PEPPER = 'test-pepper-fixed-2026';

import { TrustService } from './trust.service';

/** blockingFlagForCustomer()'s severity boundary (Phase 8) — CRITICAL/HIGH hard-block, MEDIUM/LOW don't. */
function makePrisma(customer: any, flags: any[]) {
  return {
    customer: { findFirst: jest.fn().mockResolvedValue(customer) },
    renterIdentity: {
      findUnique: jest.fn().mockResolvedValue({ id: 'identity-1' }),
    },
    blacklistEntry: { findMany: jest.fn().mockImplementation(async () => flags.filter((f) => !f.expiresAt || f.expiresAt > new Date())) },
  };
}

const CUSTOMER = { id: 'c1', identityType: 'CIN', identityNumber: 'AB123456', renterIdentityId: 'identity-1' };

describe('TrustService.blockingFlagForCustomer — severity boundary', () => {
  it('returns null when the customer is not found (cross-tenant safe)', async () => {
    const prisma = makePrisma(null, []);
    const svc = new TrustService(prisma as any);
    expect(await svc.blockingFlagForCustomer('agency-a', 'c1')).toBeNull();
  });

  it('returns null with no active flags', async () => {
    const prisma = makePrisma(CUSTOMER, []);
    const svc = new TrustService(prisma as any);
    expect(await svc.blockingFlagForCustomer('agency-a', 'c1')).toBeNull();
  });

  it.each(['LOW', 'MEDIUM'])('does not hard-block on a %s-severity flag', async (severity) => {
    const prisma = makePrisma(CUSTOMER, [{ severity, agency: { name: 'X' } }]);
    const svc = new TrustService(prisma as any);
    expect(await svc.blockingFlagForCustomer('agency-a', 'c1')).toBeNull();
  });

  it.each(['HIGH', 'CRITICAL'])('hard-blocks on a %s-severity flag', async (severity) => {
    const prisma = makePrisma(CUSTOMER, [{ severity, agency: { name: 'X' } }]);
    const svc = new TrustService(prisma as any);
    const flag = await svc.blockingFlagForCustomer('agency-a', 'c1');
    expect(flag).not.toBeNull();
    expect(flag!.severity).toBe(severity);
  });

  it('prefers CRITICAL over HIGH when both are active', async () => {
    const prisma = makePrisma(CUSTOMER, [
      { severity: 'HIGH', agency: { name: 'X' } },
      { severity: 'CRITICAL', agency: { name: 'Y' } },
    ]);
    const svc = new TrustService(prisma as any);
    const flag = await svc.blockingFlagForCustomer('agency-a', 'c1');
    expect(flag!.severity).toBe("CRITICAL");
  });

  it('a LOW flag alongside a HIGH one still hard-blocks (any qualifying flag triggers it)', async () => {
    const prisma = makePrisma(CUSTOMER, [
      { severity: 'LOW', agency: { name: 'X' } },
      { severity: 'HIGH', agency: { name: 'Y' } },
    ]);
    const svc = new TrustService(prisma as any);
    expect(await svc.blockingFlagForCustomer('agency-a', 'c1')).not.toBeNull();
  });

  // #6: an EXPIRED flag must not block bookings until the daily sweep runs.
  it('does not block on an EXPIRED HIGH/CRITICAL flag (expiresAt in the past)', async () => {
    const prisma = makePrisma(CUSTOMER, [
      { severity: 'HIGH', agency: { name: 'X' }, expiresAt: new Date(Date.now() - 60_000) },
      { severity: 'CRITICAL', agency: { name: 'Y' }, expiresAt: new Date(Date.now() - 1) },
    ]);
    const svc = new TrustService(prisma as any);
    expect(await svc.blockingFlagForCustomer('agency-a', 'c1')).toBeNull();
  });

  it('the blocking query keeps permanent (null expiry) and future flags, drops expired', async () => {
    const prisma = makePrisma(CUSTOMER, []);
    const svc = new TrustService(prisma as any);
    await svc.blockingFlagForCustomer('agency-a', 'c1');
    const where = prisma.blacklistEntry.findMany.mock.calls[0][0].where;
    expect(where.status).toBe('ACTIVE');
    // A permanent flag (expiresAt null) must still block; only actually-expired ones drop out.
    expect(where.OR).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ expiresAt: null }),
        expect.objectContaining({ expiresAt: { gt: expect.any(Date) } }),
      ]),
    );
  });

  it('a permanent blacklist flag (no expiresAt) still blocks until the sweep expires it', async () => {
    const prisma = makePrisma(CUSTOMER, [
      { severity: 'HIGH', agency: { name: 'X' }, expiresAt: null },
    ]);
    const svc = new TrustService(prisma as any);
    expect(await svc.blockingFlagForCustomer('agency-a', 'c1')).not.toBeNull();
  });
});
