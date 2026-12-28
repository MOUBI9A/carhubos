import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { demoMay } from './demo';

describe('What a visitor of the public demo may do', () => {
  it('looks at everything', () => {
    for (const url of ['/api/bookings', '/api/customers/1?x=1', '/api/reports/fleet-audit']) expect(demoMay('GET', url)).toBe(true);
    expect(demoMay('HEAD', '/api/bookings')).toBe(true);
    expect(demoMay('POST', '/api/trust/assess')).toBe(true);
    // A visitor can tell us what is hard; the page of the admin stays closed.
    expect(demoMay('POST', '/api/feedback')).toBe(true);
    expect(demoMay('POST', '/api/saas-admin/feedback/1/read')).toBe(false);
    expect(demoMay('POST', '/api/feedback/other')).toBe(false);
  });
  it('changes nothing, and gets no link that changes something', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) for (const url of ['/api/bookings', '/api/customers/1', '/api/auth/logout-everywhere', '/api/trust/blacklist', '/api/bookings?x=/trust/assess']) expect(demoMay(method, url)).toBe(false);
    expect(demoMay('DELETE', '/api/trust/assess')).toBe(false);
    for (const url of ['/api/work-orders/1/share-link', '/api/work-orders/1/share-link/', '/api/work-orders/1/share-link?a=1']) expect(demoMay('GET', url)).toBe(false);
  });
});

const run = (method: string, payload: object) => {
  const request = { method, originalUrl: '/api/bookings', url: '/bookings', cookies: { infinity_token: 'x' } };
  return new AuthGuard({ verifyAsync: jest.fn().mockResolvedValue(payload) } as never).canActivate({ switchToHttp: () => ({ getRequest: () => request }), getHandler: () => null, getClass: () => null } as never);
};

describe('The door', () => {
  it('stops a demo session that wants to save, and only that one', async () => {
    await expect(run('GET', { sub: 'u', demo: true })).resolves.toBe(true);
    await expect(run('POST', { sub: 'u', demo: true })).rejects.toThrow(ForbiddenException);
    await expect(run('POST', { sub: 'u' })).resolves.toBe(true);
  });
});

describe('Opening the demo', () => {
  const setup = (session: object | null, user: object | null = { id: 'd1', email: 'owner@demo.carhub.codes', name: 'Nadia', role: 'OWNER', agencyId: 'demo', tokenVersion: 0, agency: { onboardingStatus: 'COMPLETED' } }) => {
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ tokenVersion: 0, closedAt: null }), findFirst: jest.fn().mockResolvedValue(user) }, agency: { findFirst: jest.fn().mockResolvedValue(user && { id: 'demo' }) }, siteVisit: { upsert: jest.fn().mockResolvedValue({}) } };
    const jwt = { verifyAsync: jest.fn(() => (session ? Promise.resolve(session) : Promise.reject(new Error('no')))), signAsync: jest.fn().mockResolvedValue('t') };
    return { prisma, jwt, service: new AuthService({} as never, jwt as never, prisma as never) };
  };
  it('gives a short session that is marked as the demo, only in the example copy', async () => {
    const { service, jwt, prisma } = setup(null);
    await service.openDemo('OWNER', 'old');
    expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ role: 'OWNER', closedAt: null, agency: { subdomain: 'demo', isDemo: true, deletedAt: null } });
    expect(jwt.signAsync).toHaveBeenCalledWith(expect.objectContaining({ demo: true, agencyId: 'demo' }), { expiresIn: '3h' });
  });
  it('opens the client by the one address of the demo client, never another client', async () => {
    const { service, jwt, prisma } = setup(null, { id: 'c1', email: 'client@demo.carhub.codes', name: 'Mehdi', role: 'RENTER', agencyId: null, tokenVersion: 0, agency: null });
    await service.openDemo('RENTER');
    expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ role: 'RENTER', closedAt: null, email: 'client@demo.carhub.codes', agencyId: null });
    expect(jwt.signAsync).toHaveBeenCalledWith(expect.objectContaining({ demo: true, role: 'RENTER', agencyId: null }), { expiresIn: '3h' });
  });
  it('never throws out a person who is logged in for real, and lets a demo visitor change place', async () => {
    await expect(setup({ sub: 'u1', tv: 0 }).service.openDemo('OWNER', 'c')).rejects.toThrow(ConflictException);
    await expect(setup({ sub: 'd1', tv: 0, demo: true }).service.openDemo('AGENT', 'c')).resolves.toBeDefined();
    await expect(setup({ sub: 'u1', tv: 9 }).service.openDemo('OWNER', 'c')).resolves.toBeDefined();
  });
  it('says so when there is no demo', async () => {
    await expect(setup(null, null).service.openDemo('OWNER')).rejects.toThrow(NotFoundException);
  });
});
