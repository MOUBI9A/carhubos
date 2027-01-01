import { ConflictException, ForbiddenException, BadRequestException, NotFoundException } from '@nestjs/common';
import { PortalBookingsService } from './portal-bookings.service';

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

function setup(over: Partial<{ car: any; customer: any; open: number; phone: string; create: jest.Mock }> = {}) {
  const prisma = {
    car: { findFirst: jest.fn().mockResolvedValue('car' in over ? over.car : { id: 'car1', agencyId: 'ag1' }) },
    customer: { findFirst: jest.fn().mockImplementation((a: any) => Promise.resolve(a.where.agencyId ? ('customer' in over ? over.customer : { id: 'cus1' }) : { phone: '0612345678' })) },
    clientProfile: { findUnique: jest.fn().mockResolvedValue(over.phone ? { phone: over.phone } : null) },
    webRequest: { count: jest.fn().mockResolvedValue(0) },
    user: { findUnique: jest.fn().mockResolvedValue({ name: 'Sami El Fassi', email: 's@x.ma', isVerified: true }) },
    booking: {
      count: jest.fn().mockResolvedValue(over.open ?? 0),
      update: jest.fn().mockImplementation((a: any) => Promise.resolve({ id: a.where.id, ...a.data })),
    },
  };
  const bookings = { create: over.create ?? jest.fn().mockResolvedValue({ id: 'b1' }) };
  const requests = { ask: jest.fn().mockResolvedValue({}) };
  return { prisma, bookings, requests, svc: new PortalBookingsService(prisma as any, bookings as any, requests as any) };
}
const dto = { carId: 'car1', startDate: inDays(2), endDate: inDays(5) };

describe('PortalBookingsService.request', () => {
  it('creates the booking for the client row of the signed-in renter only', async () => {
    const { svc, prisma, bookings } = setup();
    await svc.request('u1', dto);
    expect(prisma.customer.findFirst.mock.calls[0][0].where).toEqual({ agencyId: 'ag1', userId: 'u1' });
    const [agencyId, body, actor] = bookings.create.mock.calls[0];
    expect([agencyId, actor, body.customerId]).toEqual(['ag1', 'u1', 'cus1']);
    expect(body).not.toHaveProperty('overrideReason');
    expect(prisma.booking.update.mock.calls[0][0].data).toEqual({ renterId: 'u1' });
  });
  it('sends a request, not a booking, to an agency that does not know the renter yet', async () => {
    const { svc, bookings, requests } = setup({ customer: null });
    await expect(svc.request('u1', dto)).rejects.toMatchObject({ response: { code: 'FIRST_RENTAL_PHONE', phone: '0612345678' } });
    expect(requests.ask).not.toHaveBeenCalled();
    await expect(svc.request('u1', { ...dto, phone: '0612345678' })).resolves.toEqual({ asked: true, phone: '0612345678' });
    expect(requests.ask.mock.calls[0]).toEqual([expect.objectContaining({ name: 'Sami El Fassi', phone: '0612345678', email: 's@x.ma', from: dto.startDate.slice(0, 10) }), 'u1']);
    expect(bookings.create).not.toHaveBeenCalled();
  });
  it('asks nothing more when the phone is in the account already', async () => {
    const { svc, requests } = setup({ customer: null, phone: '0655555555' });
    await expect(svc.request('u1', dto)).resolves.toEqual({ asked: true, phone: '0655555555' });
    expect(requests.ask.mock.calls[0][0]).toMatchObject({ phone: '0655555555' });
  });
  it('points to the agency when it takes no requests online', async () => {
    const { svc, requests } = setup({ customer: null, car: { id: 'car1', agencyId: 'ag1', agency: { siteOn: false } } });
    await expect(svc.request('u1', { ...dto, phone: '0612345678' })).rejects.toMatchObject({ response: { code: 'FIRST_RENTAL_IN_PERSON' } });
    expect(requests.ask).not.toHaveBeenCalled();
  });
  it('limits open requests', async () => {
    await expect(setup({ open: 3 }).svc.request('u1', dto)).rejects.toBeInstanceOf(ConflictException);
  });
  it('refuses past, reversed and very long dates, and unknown cars', async () => {
    const { svc } = setup();
    await expect(svc.request('u1', { ...dto, startDate: inDays(-3) })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.request('u1', { ...dto, endDate: inDays(1) })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.request('u1', { ...dto, endDate: inDays(95) })).rejects.toBeInstanceOf(BadRequestException);
    await expect(setup({ car: null }).svc.request('u1', dto)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('never shows the staff reason of a block to the renter', async () => {
    const create = jest.fn().mockRejectedValue(new ForbiddenException('flagged by Atlas Rent'));
    await expect(setup({ create }).svc.request('u1', dto)).rejects.toThrow(/contact the agency/);
    await expect(setup({ create }).svc.request('u1', dto)).rejects.not.toThrow(/Atlas/);
  });
});

describe('PortalBookingsService.cancel', () => {
  const cancel = (row: any) => {
    const prisma = {
      booking: { findFirst: jest.fn(({ where }: any) => Promise.resolve(row && where.renterId === 'u1' ? { id: 'b1', agencyId: 'ag1', customer: {}, car: {}, startDate: new Date(), endDate: new Date(), ...row } : null)) },
      user: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const bookings = { updateStatus: jest.fn() };
    return { bookings, svc: new PortalBookingsService(prisma as any, bookings as any, {} as any) };
  };
  it('only the own request, and only while nobody answered', async () => {
    const open = cancel({ status: 'REQUESTED' });
    await open.svc.cancel('u1', 'b1');
    expect(open.bookings.updateStatus).toHaveBeenCalledWith('ag1', 'b1', 'CANCELLED', 'u1');
    await expect(open.svc.cancel('somebody-else', 'b1')).rejects.toBeInstanceOf(NotFoundException);
    const said = cancel({ status: 'APPROVED' });
    await expect(said.svc.cancel('u1', 'b1')).rejects.toBeInstanceOf(ConflictException);
    expect(said.bookings.updateStatus).not.toHaveBeenCalled();
  });
});
