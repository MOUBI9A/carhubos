import { BadRequestException, NotFoundException } from '@nestjs/common';
import { OldRentalsService } from './old-rentals.service';

const row = (more = {}) => ({ firstName: 'Sara', lastName: 'Amrani', car: 'Dacia Logan', from: '2022-05-01', phone: '0612345678', ...more });
const day = (d: string) => new Date(`${d}T00:00:00.000Z`);

function setup() {
  const prisma = {
    customer: { findMany: jest.fn().mockResolvedValue([{ id: 'c1', phone: '+212612345678', identityNumber: 'BE1234' }]), createMany: jest.fn(), findFirst: jest.fn().mockResolvedValue(null) },
    oldRental: { findMany: jest.fn().mockResolvedValue([]), createMany: jest.fn(), findFirst: jest.fn().mockResolvedValue(null), deleteMany: jest.fn(), update: jest.fn() },
    $transaction: jest.fn(),
  };
  const storage = { upload: jest.fn(), remove: jest.fn(), createSignedUrl: jest.fn().mockResolvedValue('https://private/x') };
  const logs = { log: jest.fn() };
  return { prisma, storage, logs, service: new OldRentalsService(prisma as never, storage as never, logs as never) };
}

describe('Old rentals from before CarHub', () => {
  it('finds the client by phone or by ID number, and makes a new client one time only', async () => {
    const { service, prisma } = setup();
    const answer = await service.importMany('a1', [row(), row({ phone: undefined, identityNumber: 'be1234', from: '2023-01-01' }), row({ phone: '0699000000', firstName: 'Omar' }), row({ phone: '06 99 00 00 00', firstName: 'Omar', from: '2024-01-01' })], 'u1');
    expect(answer).toEqual({ added: 4, known: 0, clients: 1 });
    const clients = prisma.customer.createMany.mock.calls[0][0].data;
    expect(clients).toHaveLength(1);
    expect(clients[0]).toMatchObject({ agencyId: 'a1', firstName: 'Omar', phone: '0699000000' });
    expect(clients[0].identityNumber).toMatch(/^WEB-/);
    expect(prisma.oldRental.createMany.mock.calls[0][0].data.map((r: { customerId: string }) => r.customerId)).toEqual(['c1', 'c1', clients[0].id, clients[0].id]);
  });

  it('does not add the same rental again, not even twice in one file', async () => {
    const { service, prisma } = setup();
    prisma.oldRental.findMany.mockResolvedValue([{ customerId: 'c1', startDate: day('2022-05-01'), car: 'DACIA LOGAN' }]);
    expect(await service.importMany('a1', [row(), row({ from: '2022-06-01' }), row({ from: '2022-06-01', car: ' dacia logan' })], 'u1')).toEqual({ added: 1, known: 2, clients: 0 });
    expect(await service.importMany('a1', [row()], 'u1')).toEqual({ added: 0, known: 1, clients: 0 });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('refuses a rental without a person, in the future, or that ends before it starts', async () => {
    const { service, prisma } = setup();
    for (const bad of [row({ phone: undefined }), row({ from: '2999-01-01' }), row({ to: '2022-04-30' })]) await expect(service.importMany('a1', [bad], 'u1')).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('never touches the client or the paper of another agency', async () => {
    const { service, prisma, storage } = setup();
    await expect(service.add('a1', 'c-other', row(), 'u1')).rejects.toThrow(NotFoundException);
    await expect(service.look('a1', 'r-other', 'u1')).rejects.toThrow(NotFoundException);
    await expect(service.remove('a1', 'r-other', 'u1')).rejects.toThrow(NotFoundException);
    expect(prisma.customer.findFirst.mock.calls[0][0].where).toEqual({ id: 'c-other', agencyId: 'a1' });
    expect(prisma.oldRental.findFirst.mock.calls.every(([q]) => q.where.agencyId === 'a1')).toBe(true);
    expect(storage.createSignedUrl).not.toHaveBeenCalled();
    expect(prisma.oldRental.deleteMany).not.toHaveBeenCalled();
  });

  it('keeps the photo private, takes the old photo away, and says never where the file is', async () => {
    const { service, prisma, storage } = setup();
    prisma.oldRental.findFirst.mockResolvedValue({ id: 'r1', customerId: 'c1', paper: 'a1/old-rentals/old.jpg' });
    const buffer = Buffer.from('ffd8ffe000104a46494600010100000100010000', 'hex');
    expect(await service.addPaper('a1', 'r1', { mimetype: 'image/jpeg', size: buffer.length, buffer })).toEqual({ id: 'r1', hasPaper: true });
    expect(storage.upload.mock.calls[0][0]).toMatch(/^a1\/old-rentals\/[\w-]+\.jpg$/);
    expect(storage.remove).toHaveBeenCalledWith('a1/old-rentals/old.jpg');
    await expect(service.addPaper('a1', 'r1', { mimetype: 'application/pdf', size: 5, buffer: Buffer.from('hello') })).rejects.toThrow('Use a photo or a PDF.');
  });
});
