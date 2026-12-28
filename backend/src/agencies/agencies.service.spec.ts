import { NotFoundException } from '@nestjs/common';
import { AgenciesService } from './agencies.service';

/**
 * Coverage for finding #8: a soft-deleted agency must not permanently occupy
 * the `subdomain` / `contactEmail` @unique slots, or the same subdomain/email
 * can never be re-provisioned (a permanent 409 with no reclaim path). softDelete
 * renames both fields off the tombstone — embedding the row's own uuid so the
 * retired value is globally unique — which frees the original values for reuse
 * while keeping the dead row's historical identity as a readable prefix.
 *
 * A mocked Prisma is sufficient — this is about the update payload softDelete
 * writes and the deletedAt: null guard, not the DB. Also covers getMyAgency's
 * tombstone filter (the agencies module had zero specs — finding #7).
 */
function makePrisma(agencyRow: any) {
  const update = jest.fn(({ where, data }: any) =>
    Promise.resolve({ ...agencyRow, ...data, id: where.id }),
  );
  const findFirst = jest.fn().mockResolvedValue(agencyRow);
  return {
    prisma: { agency: { findFirst, update } },
    update,
    findFirst,
  };
}

describe('AgenciesService.softDelete — frees the @unique slots (finding #8)', () => {
  const LIVE = {
    id: 'agency-uuid-0001',
    name: 'Acme Rentals',
    contactEmail: 'owner@acme.ma',
    subdomain: 'acme',
    deletedAt: null,
  };

  it('stamps deletedAt AND renames subdomain + contactEmail off the tombstone', async () => {
    const { prisma, update } = makePrisma(LIVE);
    const svc = new AgenciesService(prisma as any);

    await svc.softDelete(LIVE.id);

    expect(update).toHaveBeenCalledTimes(1);
    const { where, data } = update.mock.calls[0][0];
    expect(where).toEqual({ id: LIVE.id });
    expect(data.deletedAt).toBeInstanceOf(Date);

    // The unique slots are freed: the stored values no longer equal the
    // originals, so a later re-provision of the same subdomain/email succeeds.
    expect(data.contactEmail).not.toBe(LIVE.contactEmail);
    expect(data.subdomain).not.toBe(LIVE.subdomain);

    // Historical identity kept as a prefix, uuid embedded for global uniqueness.
    expect(data.contactEmail.startsWith(LIVE.contactEmail)).toBe(true);
    expect(data.subdomain.startsWith(LIVE.subdomain)).toBe(true);
    expect(data.contactEmail).toContain(LIVE.id);
    expect(data.subdomain).toContain(LIVE.id);
  });

  it('leaves a null subdomain null (no broken tombstone string) but still frees contactEmail', async () => {
    const NULL_SUB = { ...LIVE, id: 'agency-uuid-0002', subdomain: null };
    const { prisma, update } = makePrisma(NULL_SUB);
    const svc = new AgenciesService(prisma as any);

    await svc.softDelete(NULL_SUB.id);

    const { data } = update.mock.calls[0][0];
    // A null already occupies no unique slot — must stay null, not become
    // "null.deleted-..." which would be a nonsense subdomain.
    expect(data.subdomain).toBeNull();
    expect(data.deletedAt).toBeInstanceOf(Date);
    expect(data.contactEmail).toBe(`${NULL_SUB.contactEmail}.deleted-${NULL_SUB.id}`);
  });

  it('produces a deterministic, collision-proof retired value (embeds the pk)', async () => {
    const { prisma, update } = makePrisma(LIVE);
    const svc = new AgenciesService(prisma as any);

    await svc.softDelete(LIVE.id);

    const { data } = update.mock.calls[0][0];
    expect(data.contactEmail).toBe(`owner@acme.ma.deleted-${LIVE.id}`);
    expect(data.subdomain).toBe(`acme.deleted-${LIVE.id}`);
  });

  it('404s (and does not update) when the agency is missing or already soft-deleted', async () => {
    const update = jest.fn();
    const prisma = {
      agency: { findFirst: jest.fn().mockResolvedValue(null), update },
    };
    const svc = new AgenciesService(prisma as any);

    await expect(svc.softDelete('nope')).rejects.toBeInstanceOf(NotFoundException);
    expect(update).not.toHaveBeenCalled();
  });

  it('only ever resolves a live (deletedAt: null) row — never re-tombstones', async () => {
    const { prisma, findFirst } = makePrisma(LIVE);
    const svc = new AgenciesService(prisma as any);

    await svc.softDelete(LIVE.id);

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: LIVE.id, deletedAt: null },
    });
  });
});

describe('AgenciesService.getMyAgency — tombstone filter', () => {
  const LIVE = { id: 'a1', name: 'Live Co', users: [] };

  it('returns the agency and scopes the lookup on deletedAt: null', async () => {
    const findFirst = jest.fn().mockResolvedValue(LIVE);
    const svc = new AgenciesService({ agency: { findFirst } } as any);

    await expect(svc.getMyAgency('a1')).resolves.toEqual(LIVE);
    expect(findFirst.mock.calls[0][0].where).toEqual({
      id: 'a1',
      deletedAt: null,
    });
  });

  it('never gives the secret of the calendar link', async () => {
    const findFirst = jest.fn().mockResolvedValue({ ...LIVE, calendarToken: 'secret' });
    const svc = new AgenciesService({ agency: { findFirst } } as any);
    await expect(svc.getMyAgency('a1')).resolves.toEqual(LIVE);
  });

  it('404s a soft-deleted (or missing) agency', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const svc = new AgenciesService({ agency: { findFirst } } as any);

    await expect(svc.getMyAgency('gone')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('AgenciesService.updateMyAgency', () => {
  // Regression guard for the live bug this session: `website` was accepted
  // by the DTO/frontend but had no backing column on Agency, so any update
  // including it 500'd (fixed by the additive `website` column + migration
  // 20260723144413_add_agency_website). A mocked Prisma can't catch a
  // missing-column error itself (that only surfaces against the real DB —
  // verified live via HTTP), but this pins that the service forwards every
  // field, including website, so a future edit can't silently drop it again.
  it('forwards every updatable field, including website, to prisma.agency.update', async () => {
    const update = jest.fn((args: any) => Promise.resolve({ id: 'a1', ...args.data }));
    const svc = new AgenciesService({ agency: { update } } as any);

    await svc.updateMyAgency('a1', {
      name: 'New Name',
      contactEmail: 'new@x.ma',
      businessPhone: '+212600000000',
      address: '123 Rue',
      website: 'https://example.com',
    });

    expect(update.mock.calls[0][0]).toEqual({
      where: { id: 'a1' },
      data: {
        name: 'New Name',
        contactEmail: 'new@x.ma',
        businessPhone: '+212600000000',
        address: '123 Rue',
        website: 'https://example.com',
      },
    });
  });
});

describe('The guide of the first week', () => {
  const prisma = (agency: object | null, counts: number[]) => {
    return {
      agency: { findFirst: jest.fn().mockResolvedValue(agency), update: jest.fn().mockResolvedValue({}) },
      car: { count: jest.fn().mockResolvedValueOnce(counts[0]).mockResolvedValueOnce(counts[1]) },
      customer: { count: jest.fn().mockResolvedValue(counts[2]) },
      booking: { count: jest.fn().mockResolvedValue(counts[3]) },
      user: { count: jest.fn().mockResolvedValue(counts[4]) },
    };
  };
  const NEW = { createdAt: new Date('2027-01-01'), guideClosedAt: null, isDemo: false, logoUrl: null, coverUrl: null };

  it('reads each step from what the agency has', async () => {
    const svc = new AgenciesService(prisma(NEW, [2, 0, 1, 0, 1]) as any);
    await expect(svc.firstSteps('a1')).resolves.toEqual({
      since: NEW.createdAt,
      closed: false,
      done: { car: true, photo: false, client: true, booking: false, site: false, team: false },
    });
  });

  it('is closed for an example agency, and after the owner closed it', async () => {
    await expect(new AgenciesService(prisma({ ...NEW, isDemo: true }, [1, 1, 1, 1, 3]) as any).firstSteps('a1')).resolves.toMatchObject({ closed: true });
    const db = prisma({ ...NEW, guideClosedAt: new Date() }, [1, 1, 1, 1, 3]);
    const svc = new AgenciesService(db as any);
    await expect(svc.firstSteps('a1')).resolves.toMatchObject({ closed: true, done: { team: true } });
    await svc.closeGuide('a1');
    expect(db.agency.update).toHaveBeenCalledWith({ where: { id: 'a1' }, data: { guideClosedAt: expect.any(Date) } });
  });
});
