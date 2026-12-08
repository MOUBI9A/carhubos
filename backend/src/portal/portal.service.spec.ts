import { ConflictException, NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';
import { PortalService } from './portal.service';

/**
 * Coverage for MASTER_BACKLOG §4: the renter portal's "own-data-only"
 * invariant — every method is keyed on the caller's own userId (from the
 * JWT), never a body/param id, so a renter can only ever reach their own
 * profile/documents/bookings/notifications. Module previously had zero
 * specs. A mocked Prisma is sufficient — this is about the WHERE clauses
 * the service builds, not the DB.
 */
describe('PortalService.me', () => {
  it('404s an unknown userId', async () => {
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue(null) } };
    const svc = new PortalService(prisma as any, {} as any);

    await expect(svc.me('nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reports linked:false with no renterIdentityId (no network history)', async () => {
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'u1', renterIdentityId: null }),
      },
    };
    const svc = new PortalService(prisma as any, {} as any);

    const result = await svc.me('u1');

    expect(result.trustSummary).toEqual({
      linked: false,
      message: 'no network history',
    });
  });

  it('reports the linked trust summary when a renterIdentityId exists', async () => {
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'u1', renterIdentityId: 'identity-1' }),
      },
      renterIdentity: {
        findUnique: jest.fn().mockResolvedValue({
          globalScore: 4.2,
          reviewCount: 3,
          riskLevel: 'TRUSTED',
        }),
      },
    };
    const svc = new PortalService(prisma as any, {} as any);

    const result = await svc.me('u1');

    expect(result.trustSummary).toEqual({
      linked: true,
      globalScore: 4.2,
      reviewCount: 3,
      riskLevel: 'TRUSTED',
    });
  });
});

describe('PortalService — self-scoped reads', () => {
  it('documents() scopes by ownerUserId, never a caller-supplied id', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const svc = new PortalService({ renterDocument: { findMany } } as any, {} as any);

    await svc.documents('u1');

    expect(findMany.mock.calls[0][0].where).toEqual({ ownerUserId: 'u1' });
  });

  it('bookings() scopes by renterId', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const svc = new PortalService({ booking: { findMany } } as any, {} as any);

    await svc.bookings('u1');

    expect(findMany.mock.calls[0][0].where).toEqual({ renterId: 'u1' });
  });

  it('notifications() scopes by userId', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const svc = new PortalService({ notification: { findMany } } as any, {} as any);

    await svc.notifications('u1');

    expect(findMany.mock.calls[0][0].where).toEqual({ userId: 'u1' });
  });
});

describe('PortalService.markNotificationRead', () => {
  it('404s another user\'s notification — a cross-user write is impossible (updateMany scoped by { id, userId })', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const svc = new PortalService({ notification: { updateMany } } as any, {} as any);

    await expect(
      svc.markNotificationRead('attacker', 'someone-elses-notification'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(updateMany.mock.calls[0][0].where).toEqual({
      id: 'someone-elses-notification',
      userId: 'attacker',
    });
  });

  it('marks the caller\'s own notification read', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const svc = new PortalService({ notification: { updateMany } } as any, {} as any);

    const result = await svc.markNotificationRead('u1', 'notif-1');

    expect(result).toEqual({ id: 'notif-1', read: true });
  });
});

describe('PortalService.createDocument / getDocumentDownloadUrl — Vault entity-linking', () => {
  function makeFile(overrides: Partial<Record<string, any>> = {}) {
    return {
      originalname: 'cin-front.jpg',
      mimetype: 'image/jpeg',
      size: 1024,
      buffer: Buffer.from('jpeg-bytes'),
      ...overrides,
    };
  }
  function makeStorage() {
    return {
      upload: jest.fn().mockResolvedValue(undefined),
      createSignedUrl: jest.fn().mockResolvedValue('https://signed.example/x'),
      remove: jest.fn().mockResolvedValue(undefined),
    };
  }

  it('rejects a disallowed mime type before touching storage', async () => {
    const storage = makeStorage();
    const prisma = { renterDocument: { create: jest.fn() } };
    const svc = new PortalService(prisma as any, storage as any);

    await expect(
      svc.createDocument(
        'renter-1',
        { type: 'CIN_FRONT' } as any,
        makeFile({ mimetype: 'application/zip' }),
      ),
    ).rejects.toThrow(/Unsupported file type/);
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('namespaces the storage path under the renter\'s own userId, never an agencyId', async () => {
    const storage = makeStorage();
    const prisma = {
      renterDocument: { create: jest.fn((args: any) => Promise.resolve(args.data)) },
    };
    const svc = new PortalService(prisma as any, storage as any);

    await svc.createDocument('renter-1', { type: 'CIN_FRONT' }, makeFile());

    const [storagePath] = storage.upload.mock.calls[0];
    expect(storagePath.startsWith('renter-documents/renter-1/')).toBe(true);
    expect(prisma.renterDocument.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ ownerUserId: 'renter-1', storagePath }),
      }),
    );
  });

  it('cleans up the just-uploaded object if the metadata insert fails', async () => {
    const storage = makeStorage();
    const prisma = {
      renterDocument: { create: jest.fn().mockRejectedValue(new Error('db down')) },
    };
    const svc = new PortalService(prisma as any, storage as any);

    await expect(
      svc.createDocument('renter-1', { type: 'CIN_FRONT' } as any, makeFile()),
    ).rejects.toThrow('db down');
    expect(storage.remove).toHaveBeenCalledTimes(1);
  });

  it('metadata-failure log excludes the storage path (user id + filename) (R-04)', async () => {
    const storage = makeStorage();
    const prisma = {
      renterDocument: { create: jest.fn().mockRejectedValue(new Error('db down')) },
    };
    const svc = new PortalService(prisma as any, storage as any);
    const logger = { error: jest.fn(), log: jest.fn(), warn: jest.fn() };
    (svc as any).logger = logger;

    await expect(
      svc.createDocument(
        'renter-secret-id',
        { type: 'CIN_FRONT' } as any,
        makeFile({ originalname: 'passport-scan.jpg' }),
      ),
    ).rejects.toThrow('db down');

    const logged = logger.error.mock.calls.map((c: any[]) => String(c[0])).join('\n');
    expect(logged).not.toContain('renter-secret-id');
    expect(logged).not.toContain('passport-scan');
    expect(logged).toContain('ext=.jpg');
  });

  it('getDocumentDownloadUrl 404s on a document owned by someone else', async () => {
    const storage = makeStorage();
    const prisma = { renterDocument: { findFirst: jest.fn().mockResolvedValue(null) } };
    const svc = new PortalService(prisma as any, storage as any);

    await expect(
      svc.getDocumentDownloadUrl('renter-1', 'someone-elses-doc'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.createSignedUrl).not.toHaveBeenCalled();
  });

  it('getDocumentDownloadUrl signs a URL for the caller\'s own document', async () => {
    const storage = makeStorage();
    const prisma = {
      renterDocument: {
        findFirst: jest.fn().mockResolvedValue({ storagePath: 'renter-documents/renter-1/x' }),
      },
    };
    const svc = new PortalService(prisma as any, storage as any);

    const result = await svc.getDocumentDownloadUrl('renter-1', 'doc-1');

    expect(storage.createSignedUrl).toHaveBeenCalledWith('renter-documents/renter-1/x');
    expect(result.url).toBe('https://signed.example/x');
  });
});

describe('PortalService.claimInvite', () => {
  const FUTURE = () => new Date(Date.now() + 60_000);
  const inviteRow = (over: any = {}) => ({
    id: 'inv-1',
    customerId: 'c1',
    agencyId: 'a1',
    status: 'PENDING',
    consumedAt: null,
    expiresAt: FUTURE(),
    customer: {
      id: 'c1',
      userId: null,
      renterIdentityId: null,
      agencyId: 'a1',
      agency: { name: 'Atlas Cars' },
    },
    ...over,
  });
  const txPrisma = (row: any, callerIdentityId: any = null) => {
    const customerUpdate = jest.fn().mockResolvedValue({});
    const inviteUpdate = jest.fn().mockResolvedValue({});
    const prisma = {
      customerInvite: {
        findUnique: jest.fn().mockResolvedValue(row),
        update: inviteUpdate,
      },
      customer: { update: customerUpdate },
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ renterIdentityId: callerIdentityId }),
      },
      $transaction: jest.fn(async (ops: any[]) => Promise.all(ops)),
    };
    return { prisma, customerUpdate, inviteUpdate };
  };

  it('404s an unknown token and looks it up by hash, never plaintext', async () => {
    const { prisma } = txPrisma(null);
    const svc = new PortalService(prisma as any, {} as any);
    await expect(svc.claimInvite('renter-1', 'nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.customerInvite.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tokenHash: createHash('sha256').update('nope').digest('hex'),
        },
      }),
    );
  });

  it.each([['CONSUMED', { consumedAt: new Date() }], ['REVOKED', {}], ['EXPIRED', {}]])(
    '404s a %s invite without touching the customer',
    async (_status: string, extra: any) => {
      const row = inviteRow({ status: _status, ...extra });
      const { prisma, customerUpdate } = txPrisma(row);
      const svc = new PortalService(prisma as any, {} as any);
      await expect(svc.claimInvite('renter-1', 'tok')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(customerUpdate).not.toHaveBeenCalled();
    },
  );

  it('404s an expired invite and flips it to EXPIRED', async () => {
    const row = inviteRow({ expiresAt: new Date(Date.now() - 1000) });
    const { prisma, customerUpdate, inviteUpdate } = txPrisma(row);
    const svc = new PortalService(prisma as any, {} as any);
    await expect(svc.claimInvite('renter-1', 'tok')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(inviteUpdate).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { status: 'EXPIRED' },
    });
    expect(customerUpdate).not.toHaveBeenCalled();
  });

  it('404s when the invite agency disagrees with its customer agency (cross-tenant guard)', async () => {
    const row = inviteRow({ agencyId: 'other-agency' });
    const { prisma, customerUpdate } = txPrisma(row);
    const svc = new PortalService(prisma as any, {} as any);
    await expect(svc.claimInvite('renter-1', 'tok')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(customerUpdate).not.toHaveBeenCalled();
  });

  it('refuses to re-link a customer already claimed by a DIFFERENT account', async () => {
    const row = inviteRow();
    row.customer.userId = 'someone-else';
    const { prisma, customerUpdate } = txPrisma(row);
    const svc = new PortalService(prisma as any, {} as any);
    await expect(svc.claimInvite('renter-1', 'tok')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(customerUpdate).not.toHaveBeenCalled();
  });

  it('links userId (and renterIdentityId where applicable) and consumes the invite', async () => {
    const { prisma, customerUpdate, inviteUpdate } = txPrisma(
      inviteRow(),
      'identity-9',
    );
    const svc = new PortalService(prisma as any, {} as any);
    const result = await svc.claimInvite('renter-1', 'tok');
    expect(customerUpdate).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { userId: 'renter-1', renterIdentityId: 'identity-9' },
    });
    expect(inviteUpdate).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: {
        status: 'CONSUMED',
        consumedAt: expect.any(Date),
        consumedByUserId: 'renter-1',
      },
    });
    expect(result).toEqual({ agencyId: 'a1', agencyName: 'Atlas Cars' });
  });

  it('does not overwrite an existing customer renterIdentityId / sets only userId when caller has none', async () => {
    const row = inviteRow();
    row.customer.renterIdentityId = 'existing-identity';
    const { prisma, customerUpdate } = txPrisma(row, 'identity-9');
    const svc = new PortalService(prisma as any, {} as any);
    await svc.claimInvite('renter-1', 'tok');
    expect(customerUpdate).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { userId: 'renter-1' },
    });
  });
});
