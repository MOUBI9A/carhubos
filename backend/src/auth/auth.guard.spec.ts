// AuthGuard throws at import time if JWT_SECRET is unset (fail-fast) — set it
// before importing, matching the pattern used in trust.assess.spec.ts for
// IDENTITY_PEPPER.
process.env.JWT_SECRET = 'test-jwt-secret-fixed-2026';

import { UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from './auth.guard';

function makeContext(request: any) {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as any;
}

describe('AuthGuard', () => {
  it('throws Unauthorized when there is no cookie or Authorization header', async () => {
    const jwtService = { verifyAsync: jest.fn() };
    const guard = new AuthGuard(jwtService as any);

    await expect(
      guard.canActivate(makeContext({ cookies: {}, headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('throws Unauthorized when the token fails verification (invalid/expired)', async () => {
    const jwtService = { verifyAsync: jest.fn().mockRejectedValue(new Error('bad token')) };
    const guard = new AuthGuard(jwtService as any);

    await expect(
      guard.canActivate(makeContext({ cookies: { infinity_token: 'bad' }, headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts a valid cookie token and aliases the JWT sub claim as user.id', async () => {
    const payload = { sub: 'user-1', email: 'a@b.com', role: 'OWNER', agencyId: 'agency-1' };
    const jwtService = { verifyAsync: jest.fn().mockResolvedValue(payload) };
    const guard = new AuthGuard(jwtService as any);

    const request: any = { cookies: { infinity_token: 'good-token' }, headers: {} };
    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);

    expect(request.user).toMatchObject({ ...payload, id: 'user-1' });
    expect(jwtService.verifyAsync).toHaveBeenCalledWith('good-token', {
      secret: 'test-jwt-secret-fixed-2026',
    });
  });

  it('falls back to a Bearer Authorization header when there is no cookie', async () => {
    const payload = { sub: 'user-2', role: 'AGENT', agencyId: 'agency-1' };
    const jwtService = { verifyAsync: jest.fn().mockResolvedValue(payload) };
    const guard = new AuthGuard(jwtService as any);

    const request: any = { cookies: {}, headers: { authorization: 'Bearer header-token' } };
    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);

    expect(jwtService.verifyAsync).toHaveBeenCalledWith('header-token', expect.anything());
    expect(request.user.id).toBe('user-2');
  });

  it('ignores a non-Bearer Authorization scheme', async () => {
    const jwtService = { verifyAsync: jest.fn() };
    const guard = new AuthGuard(jwtService as any);

    await expect(
      guard.canActivate(
        makeContext({ cookies: {}, headers: { authorization: 'Basic dXNlcjpwYXNz' } }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('prefers the cookie over the Authorization header when both are present', async () => {
    const payload = { sub: 'cookie-user' };
    const jwtService = { verifyAsync: jest.fn().mockResolvedValue(payload) };
    const guard = new AuthGuard(jwtService as any);

    const request: any = {
      cookies: { infinity_token: 'cookie-token' },
      headers: { authorization: 'Bearer header-token' },
    };
    await guard.canActivate(makeContext(request));

    expect(jwtService.verifyAsync).toHaveBeenCalledWith('cookie-token', expect.anything());
  });
});

describe('AuthGuard: a session that must end', () => {
  const open = { tokenVersion: 3, closedAt: null, isVerified: true, agency: { deletedAt: null, onboardingStatus: 'COMPLETED', onboardingCurrentStep: 5 } };
  const enter = async (sub: string, tv: number | undefined, row: unknown) => {
    const jwt = { verifyAsync: jest.fn().mockResolvedValue({ sub, tv, role: 'AGENT', agencyId: 'a' }) };
    const findUnique = jest.fn().mockResolvedValue(row);
    const guard = new AuthGuard(jwt as any, undefined, { user: { findUnique } } as any);
    return { findUnique, result: await guard.canActivate(makeContext({ cookies: { infinity_token: 't' }, headers: {} })).catch((e) => e.response?.code ?? e.message) };
  };

  it('works with the current number and asks the database once', async () => {
    expect((await enter('s1', 3, open)).result).toBe(true);
    const again = await enter('s1', 3, open);
    expect([again.result, again.findUnique.mock.calls.length]).toEqual([true, 0]);
  });
  it.each([
    ['logged out everywhere', 2, open],
    ['a token from before the numbers', undefined, open],
    ['removed from the agency', 3, { ...open, closedAt: new Date() }],
    ['the agency is closed', 3, { ...open, agency: { ...open.agency, deletedAt: new Date() } }],
    ['the account does not exist any more', 3, null],
  ])('ends: %s', async (name, tv, row) => {
    expect((await enter(name, tv, row)).result).toBe('SESSION_ENDED');
  });
  it('a token from before the numbers works until the first change', async () => {
    expect((await enter('old', undefined, { ...open, tokenVersion: 0 })).result).toBe(true);
  });
});

describe('AuthGuard: a founder inside an agency', () => {
  const enter = (founderVersion: number, impTv: number | undefined) => {
    const payload = { sub: 'target-9', role: 'ROOT_ADMIN', isImpersonated: true, impersonatorId: 'founder-' + founderVersion, tv: 0, impTv };
    const findUnique = jest.fn(({ where }: any) => Promise.resolve({ tokenVersion: where.id === 'target-9' ? 0 : founderVersion, closedAt: null, isVerified: true, agency: null }));
    const guard = new AuthGuard({ verifyAsync: jest.fn().mockResolvedValue(payload) } as any, undefined, { user: { findUnique } } as any);
    return guard.canActivate(makeContext({ cookies: { infinity_token: 't' }, headers: {} }));
  };
  it('goes on while the founder is logged in', async () => expect(await enter(5, 5)).toBe(true));
  it('ends when the founder is logged out everywhere', async () => {
    await expect(enter(6, 5)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
