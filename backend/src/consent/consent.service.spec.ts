import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConsentService } from './consent.service';

/**
 * Security-critical unit tests for the consent invariant. A mocked Prisma is
 * sufficient — every assertion is about the guard logic, not the DB. The DB
 * lifecycle (request → approve → read → revoke → 403) is proven separately by
 * a throwaway live harness during verification.
 */
function makePrisma() {
  return {
    consentGrant: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    renterDocument: { findMany: jest.fn(), findFirst: jest.fn() },
    user: { findUnique: jest.fn() },
    agency: { findUnique: jest.fn() },
    notification: { createMany: jest.fn() },
  };
}

describe('ConsentService', () => {
  describe('readDocuments — THE INVARIANT', () => {
    it('throws Forbidden and reads nothing when no active grant exists', async () => {
      const prisma = makePrisma();
      prisma.consentGrant.findFirst.mockResolvedValue(null);
      const svc = new ConsentService(prisma as any, {} as any);

      await expect(
        svc.readDocuments('agency-1', 'renter-1'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      // The active-grant query must pin: same agency, same renter, APPROVED,
      // not revoked, not expired.
      const where = prisma.consentGrant.findFirst.mock.calls[0][0].where;
      expect(where).toMatchObject({
        agencyId: 'agency-1',
        grantorUserId: 'renter-1',
        status: 'APPROVED',
        revokedAt: null,
      });
      expect(where.expiresAt.gt).toBeInstanceOf(Date);
      // No grant → the global vault is never queried.
      expect(prisma.renterDocument.findMany).not.toHaveBeenCalled();
    });

    it('reads the GLOBAL vault (RenterDocument), in-scope only, when a grant is active', async () => {
      const prisma = makePrisma();
      prisma.consentGrant.findFirst.mockResolvedValue({
        id: 'g1',
        scope: ['DRIVING_LICENSE'],
        expiresAt: new Date(Date.now() + 60_000),
      });
      prisma.renterDocument.findMany.mockResolvedValue([
        {
          id: 'rd1',
          type: 'DRIVING_LICENSE',
          label: 'Driving licence',
          fileUrl: 'https://x/rd1',
          verified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);
      const svc = new ConsentService(prisma as any, {} as any);

      const res = await svc.readDocuments('agency-1', 'renter-1');

      // Reads the renter-owned vault (NOT Customer/CustomerDocument), and the
      // scope filter is pushed into the query — out-of-scope types never load.
      const args = prisma.renterDocument.findMany.mock.calls[0][0];
      expect(args.where).toEqual({
        ownerUserId: 'renter-1',
        type: { in: ['DRIVING_LICENSE'] },
      });
      expect(res.documents).toEqual([
        expect.objectContaining({ id: 'rd1', type: 'DRIVING_LICENSE', verified: true }),
      ]);
    });
  });

  describe('approve / revoke: grantor-only, one step', () => {
    const make = (grant: any, count: number) => {
      const prisma = makePrisma();
      prisma.consentGrant.updateMany.mockImplementation(({ data }: any) => {
        if (count) Object.assign(grant, data);
        return Promise.resolve({ count });
      });
      prisma.consentGrant.findUnique.mockImplementation(() => Promise.resolve(grant));
      return { prisma, svc: new ConsentService(prisma as any, {} as any) };
    };

    it.each(['approve', 'revoke'] as const)('%s → 404 when the caller is not the grantor', async (what) => {
      const { svc, prisma } = make({ id: 'g1', grantorUserId: 'other-renter', status: 'PENDING' }, 0);
      await expect(svc[what]('renter-1', 'g1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.consentGrant.updateMany.mock.calls[0][0].where).toMatchObject({ id: 'g1', grantorUserId: 'renter-1' });
    });

    it('a "yes" cannot undo a "no" of the same moment', async () => {
      const { svc, prisma } = make({ id: 'g1', grantorUserId: 'renter-1', status: 'REVOKED' }, 0);
      await expect(svc.approve('renter-1', 'g1')).rejects.toThrow('Only a pending grant can be approved.');
      expect(prisma.consentGrant.updateMany.mock.calls[0][0].where.status).toEqual({ in: ['PENDING'] });
    });

    it('approve sets APPROVED with a 7-day window and notifies the requester', async () => {
      const { svc, prisma } = make({ id: 'g1', grantorUserId: 'renter-1', requestedByUserId: 'staff-1', status: 'PENDING' }, 1);
      const res: any = await svc.approve('renter-1', 'g1');
      expect(res.status).toBe('APPROVED');
      expect(Math.round((res.expiresAt.getTime() - res.approvedAt.getTime()) / 86_400_000)).toBe(7);
      expect(prisma.notification.createMany).toHaveBeenCalledTimes(1);
    });

    it('revoke works from APPROVED and stamps revokedAt', async () => {
      const { svc, prisma } = make({ id: 'g1', grantorUserId: 'renter-1', status: 'APPROVED' }, 1);
      const res: any = await svc.revoke('renter-1', 'g1');
      expect(res.status).toBe('REVOKED');
      expect(res.revokedAt).toBeInstanceOf(Date);
      expect(prisma.consentGrant.updateMany.mock.calls[0][0].where.status).toEqual({ in: ['PENDING', 'APPROVED'] });
    });
  });

  describe('requestGrant — resolution & dedup', () => {
    it('404s a non-RENTER target (no cross-account existence leak)', async () => {
      const prisma = makePrisma();
      prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'AGENT' });
      const svc = new ConsentService(prisma as any, {} as any);

      await expect(
        svc.requestGrant('agency-1', 'staff-1', {
          renterUserId: 'u1',
          scope: ['CIN_FRONT'],
        } as any),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects a duplicate live grant with the same scope', async () => {
      const prisma = makePrisma();
      prisma.user.findUnique.mockResolvedValue({ id: 'r1', role: 'RENTER' });
      prisma.consentGrant.findMany.mockResolvedValue([{ scope: ['CIN_FRONT'] }]);
      const svc = new ConsentService(prisma as any, {} as any);

      await expect(
        svc.requestGrant('agency-1', 'staff-1', {
          renterUserId: 'r1',
          scope: ['CIN_FRONT'],
        } as any),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('stamps the caller agencyId + requester and notifies the renter', async () => {
      const prisma = makePrisma();
      prisma.user.findUnique.mockResolvedValue({ id: 'r1', role: 'RENTER' });
      prisma.consentGrant.findMany.mockResolvedValue([]);
      prisma.consentGrant.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'g-new', ...data }),
      );
      prisma.agency.findUnique.mockResolvedValue({ name: 'Acme Cars' });
      const svc = new ConsentService(prisma as any, {} as any);

      const grant = await svc.requestGrant('agency-1', 'staff-1', {
        renterUserId: 'r1',
        scope: ['CIN_FRONT'],
      });

      const created = prisma.consentGrant.create.mock.calls[0][0].data;
      expect(created).toMatchObject({
        grantorUserId: 'r1',
        agencyId: 'agency-1',
        requestedByUserId: 'staff-1',
        status: 'PENDING',
      });
      expect(grant.id).toBe('g-new');
      const notif = prisma.notification.createMany.mock.calls[0][0].data[0];
      expect(notif).toMatchObject({ userId: 'r1', type: 'CONSENT_REQUESTED' });
    });
  });

  describe('expireDueGrants', () => {
    it('flips past-due APPROVED grants to EXPIRED', async () => {
      const prisma = makePrisma();
      prisma.consentGrant.updateMany.mockResolvedValue({ count: 3 });
      const svc = new ConsentService(prisma as any, {} as any);

      const n = await svc.expireDueGrants();
      expect(n).toBe(3);
      const where = prisma.consentGrant.updateMany.mock.calls[0][0].where;
      expect(where.status).toBe('APPROVED');
      expect(where.expiresAt.lte).toBeInstanceOf(Date);
      expect(prisma.consentGrant.updateMany.mock.calls[0][0].data).toEqual({
        status: 'EXPIRED',
      });
    });
  });

  describe('getConsentedDocumentDownloadUrl — Vault entity-linking', () => {
    function makeStorage() {
      return {
        upload: jest.fn(),
        createSignedUrl: jest.fn().mockResolvedValue('https://signed.example/x'),
        remove: jest.fn(),
      };
    }

    it('throws Forbidden and never touches storage when no active grant exists', async () => {
      const prisma = makePrisma();
      prisma.consentGrant.findFirst.mockResolvedValue(null);
      const storage = makeStorage();
      const svc = new ConsentService(prisma as any, storage as any);

      await expect(
        svc.getConsentedDocumentDownloadUrl('agency-1', 'renter-1', 'doc-1'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.renterDocument.findFirst).not.toHaveBeenCalled();
      expect(storage.createSignedUrl).not.toHaveBeenCalled();
    });

    it('404s a document outside the grant\'s scope, even with an active grant', async () => {
      const prisma = makePrisma();
      prisma.consentGrant.findFirst.mockResolvedValue({
        id: 'g1',
        scope: ['DRIVING_LICENSE'],
      });
      prisma.renterDocument.findFirst.mockResolvedValue(null); // scope filter excluded it
      const storage = makeStorage();
      const svc = new ConsentService(prisma as any, storage as any);

      await expect(
        svc.getConsentedDocumentDownloadUrl('agency-1', 'renter-1', 'cin-doc'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.renterDocument.findFirst.mock.calls[0][0].where).toEqual({
        id: 'cin-doc',
        ownerUserId: 'renter-1',
        type: { in: ['DRIVING_LICENSE'] },
      });
      expect(storage.createSignedUrl).not.toHaveBeenCalled();
    });

    it('404s a document that has no real uploaded file (only a legacy fileUrl, or nothing)', async () => {
      const prisma = makePrisma();
      prisma.consentGrant.findFirst.mockResolvedValue({ id: 'g1', scope: ['CIN_FRONT'] });
      prisma.renterDocument.findFirst.mockResolvedValue({ storagePath: null });
      const storage = makeStorage();
      const svc = new ConsentService(prisma as any, storage as any);

      await expect(
        svc.getConsentedDocumentDownloadUrl('agency-1', 'renter-1', 'cin-doc'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(storage.createSignedUrl).not.toHaveBeenCalled();
    });

    it('signs a URL for an in-scope document under an active grant', async () => {
      const prisma = makePrisma();
      prisma.consentGrant.findFirst.mockResolvedValue({ id: 'g1', scope: ['CIN_FRONT'] });
      prisma.renterDocument.findFirst.mockResolvedValue({
        storagePath: 'renter-documents/renter-1/cin.jpg',
      });
      const storage = makeStorage();
      const svc = new ConsentService(prisma as any, storage as any);

      const result = await svc.getConsentedDocumentDownloadUrl('agency-1', 'renter-1', 'cin-doc');

      expect(storage.createSignedUrl).toHaveBeenCalledWith('renter-documents/renter-1/cin.jpg', 60);
      expect(result.url).toBe('https://signed.example/x');
    });
  });
});
