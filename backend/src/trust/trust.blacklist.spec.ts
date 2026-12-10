import { NotFoundException } from '@nestjs/common';
import { TrustService } from './trust.service';

/**
 * F6 regression: createBlacklistEntry verified the *customer* is local but
 * passed the optional DTO bookingId straight into the cross-tenant
 * BlacklistEntry. A caller could attach their report to another agency's
 * booking. A supplied bookingId must now belong to the caller's agency.
 */
describe('TrustService.createBlacklistEntry — bookingId ownership (F6)', () => {
  const CUSTOMER = {
    id: 'c1',
    renterIdentityId: 'id-1',
    identityType: 'CIN',
    identityNumber: '123456789',
  };

  function makeService(booking: any | null) {
    const prisma = {
      customer: {
        findFirst: jest.fn().mockResolvedValue(CUSTOMER),
        update: jest.fn().mockResolvedValue({}),
      },
      renterIdentity: { findUnique: jest.fn().mockResolvedValue({ id: 'id-1' }) },
      booking: { findFirst: jest.fn().mockResolvedValue(booking) },
      blacklistEntry: { create: jest.fn().mockResolvedValue({ id: 'be-1' }) },
    };
    const svc = new TrustService(prisma as any);
    return { svc, prisma };
  }

  it('rejects a foreign bookingId (another agency) — 404, no entry, no customer BLACKLISTED mirror', async () => {
    const { svc, prisma } = makeService(null); // booking not in caller's agency
    await expect(
      svc.createBlacklistEntry('agency-a', {
        customerId: 'c1',
        bookingId: 'foreign-booking-of-agency-b',
        reason: 'fraud',
        severity: 'HIGH',
      } as any),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.blacklistEntry.create).not.toHaveBeenCalled();
    expect(prisma.customer.update).not.toHaveBeenCalled();
  });

  it('accepts a local bookingId — creates the entry linked to it', async () => {
    const { svc, prisma } = makeService({ id: 'b-local', agencyId: 'agency-a' });
    (svc as any).recompute = jest.fn().mockResolvedValue(undefined);
    await svc.createBlacklistEntry('agency-a', {
      customerId: 'c1',
      bookingId: 'b-local',
      reason: 'damage',
      severity: 'MEDIUM',
    } as any);
    expect(prisma.blacklistEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          bookingId: 'b-local',
          agencyId: 'agency-a',
        }),
      }),
    );
    expect((svc as any).recompute).toHaveBeenCalledWith('id-1');
  });
});