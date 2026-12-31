import { NotFoundException } from '@nestjs/common';
import { ClientMessagesService, kindFor } from './client-messages.service';
import { localeFor, messageText } from './texts';

const now = new Date('2026-12-28T10:00:00Z');
const d = (day: string) => new Date(`${day}T00:00:00.000Z`);
const rental = (status: string, start: string, end: string, created = '2026-10-01') => ({ status, startDate: d(start), endDate: d(end), createdAt: d(created) });

describe('which message fits a rental today', () => {
  it('follows the rental: confirmed, given, back, late, thanks', () => {
    expect(kindFor(rental('APPROVED', '2027-01-05', '2027-01-09', '2026-12-28'), now)).toBe('CONFIRM');
    expect(kindFor(rental('APPROVED', '2026-12-29', '2027-01-02'), now)).toBe('PICKUP');
    expect(kindFor(rental('ACTIVE', '2026-12-20', '2026-12-29'), now)).toBe('RETURN');
    expect(kindFor(rental('ACTIVE', '2026-12-20', '2026-12-27'), now)).toBe('LATE');
    expect(kindFor(rental('COMPLETED', '2026-12-20', '2026-12-27'), now)).toBe('THANKS');
  });
  it('says nothing when there is nothing to say', () => {
    expect(kindFor(rental('REQUESTED', '2026-12-29', '2027-01-02'), now)).toBeNull();
    expect(kindFor(rental('CANCELLED', '2026-12-29', '2027-01-02'), now)).toBeNull();
    expect(kindFor(rental('APPROVED', '2027-01-05', '2027-01-09'), now)).toBeNull();
    expect(kindFor(rental('ACTIVE', '2026-12-20', '2027-01-09'), now)).toBeNull();
    expect(kindFor(rental('COMPLETED', '2026-12-01', '2026-12-10'), now)).toBeNull();
  });
});

describe('the words', () => {
  const facts = { firstName: 'Salma', agency: 'Atlas Rent', car: 'Dacia Logan', from: d('2026-12-29'), to: d('2027-01-02'), today: false, time: '14:30', place: 'Aéroport' };
  it('say when and where in each language', () => {
    expect(messageText('PICKUP', 'fr', facts)).toContain('demain à 14:30, lieu : Aéroport');
    expect(messageText('PICKUP', 'en', facts)).toContain('tomorrow at 14:30, place: Aéroport');
    expect(messageText('PICKUP', 'ar', facts)).toContain('غدًا على الساعة 14:30');
    expect(messageText('LATE', 'fr', facts)).toContain('samedi 2 janvier');
  });
  it('choose the language by the number', () => {
    expect(localeFor('212612345678', 'ar')).toBe('ar');
    expect(localeFor('212612345678', null)).toBe('fr');
    expect(localeFor('33612345678', 'ar')).toBe('fr');
    expect(localeFor('4915112345678', 'fr')).toBe('en');
  });
});

describe('the list of an agency', () => {
  const row = (over: object = {}) => ({ id: 'b1', ...rental('APPROVED', '2026-12-29', '2027-01-02'), givePlace: null, giveTime: null, backPlace: null, backTime: null, car: { brand: 'Dacia', model: 'Logan', licensePlate: '1-A-6' }, customer: { firstName: 'Salma', lastName: 'I', phone: '0612345678', status: 'ACTIVE' }, clientMessages: [], ...over });
  const setup = (rows: object[], own = true) => {
    const prisma = { agency: { findUnique: jest.fn().mockResolvedValue({ name: 'Atlas', emailLanguage: 'fr' }) }, booking: { findMany: jest.fn().mockResolvedValue(rows), findFirst: jest.fn().mockResolvedValue(own ? { id: 'b1' } : null) }, clientMessage: { upsert: jest.fn().mockResolvedValue({ sentAt: now }), deleteMany: jest.fn() } };
    return { prisma, service: new ClientMessagesService(prisma as never, { linkFor: () => 'https://x.ma/my/key' } as never) };
  };
  it('keeps to the agency, and leaves out numbers that are no numbers and people on the blacklist', async () => {
    const { prisma, service } = setup([row(), row({ id: 'b2', customer: { firstName: 'X', lastName: 'Y', phone: '12', status: 'ACTIVE' } }), row({ id: 'b3', customer: { firstName: 'X', lastName: 'Y', phone: '0612345679', status: 'BLACKLISTED' } })]);
    const list = await service.today('a1', now);
    expect(list.map((m) => m.bookingId)).toEqual(['b1']);
    expect(list[0].phone).toBe('212612345678');
    expect(prisma.booking.findMany.mock.calls[0][0].where.agencyId).toBe('a1');
  });
  it('brings the page of the client in the first message, until they have an account', async () => {
    const fresh = { ...rental('APPROVED', '2027-01-20', '2027-01-25'), createdAt: now };
    const known = { firstName: 'Ali', lastName: 'B', phone: '0612345670', status: 'ACTIVE', user: { isVerified: true } };
    const { service } = setup([row(fresh), row({ ...fresh, id: 'b2', customer: known })]);
    const list = await service.today('a1', now);
    expect(list.map((m) => m.kind)).toEqual(['CONFIRM', 'CONFIRM']);
    expect(Object.values(list[0].texts).every((t) => t.includes('https://x.ma/my/key'))).toBe(true);
    expect(Object.values(list[1].texts).some((t) => t.includes('/my/'))).toBe(false);
  });
  it('never marks a rental of another agency', async () => {
    const { prisma, service } = setup([], false);
    await expect(service.mark('a1', 'u1', 'b9', 'PICKUP', true)).rejects.toThrow(NotFoundException);
    expect(prisma.clientMessage.upsert).not.toHaveBeenCalled();
  });
});
