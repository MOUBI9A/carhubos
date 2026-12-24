import { ConflictException, NotFoundException } from '@nestjs/common';
import { LocksService } from './locks.service';

const nadia = { id: 'u1', name: 'Nadia', agencyId: 'a1' };
const ahmed = { id: 'u2', name: 'Ahmed', agencyId: 'a1' };

function setup(lock: any = null, won = true) {
  const prisma: any = {
    car: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
    $queryRaw: jest.fn().mockResolvedValue(won ? [{ id: 'edit:c1' }] : []),
    editLock: { findFirst: jest.fn().mockResolvedValue(lock), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    carDocument: { findFirst: jest.fn().mockResolvedValue({ carId: 'c1' }) },
    user: { findUnique: jest.fn() },
  };
  return { prisma, locks: new LocksService(prisma) };
}

describe('car locks', () => {
  it('gives the car to the first person', async () => {
    await expect(setup().locks.take(nadia, 'c1', 'edit')).resolves.toEqual({ mine: true, by: null });
  });

  it('tells the second person who has it', async () => {
    const { locks } = setup({ userId: 'u2', userName: 'Ahmed' }, false);
    await expect(locks.take(nadia, 'c1', 'edit')).resolves.toEqual({ mine: false, by: 'Ahmed' });
  });

  it('refuses a change with a clear sentence, but not for the person who has the lock', async () => {
    const { locks } = setup({ userId: 'u2', userName: 'Ahmed' });
    await expect(locks.assertFree(nadia, 'c1', 'edit')).rejects.toMatchObject({
      response: { code: 'CAR_LOCKED', by: 'Ahmed', message: 'Ahmed is currently editing this car.' },
    });
    await expect(locks.assertPaperFree(nadia, 'p1')).rejects.toBeInstanceOf(ConflictException);
    await expect(locks.assertFree(ahmed, 'c1', 'edit')).resolves.toBeUndefined();
  });

  it('never locks a car of another agency', async () => {
    const { prisma, locks } = setup();
    prisma.car.findFirst.mockResolvedValue(null);
    await expect(locks.take(nadia, 'other', 'edit')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.car.findFirst.mock.calls[0][0].where).toEqual({ id: 'other', agencyId: 'a1' });
  });

  it('lets only its owner give the car back', async () => {
    const { prisma, locks } = setup();
    await locks.release(nadia, 'c1', 'edit');
    expect(prisma.editLock.deleteMany.mock.calls[0][0].where).toEqual({ id: 'edit:c1', agencyId: 'a1', userId: 'u1' });
  });
});
