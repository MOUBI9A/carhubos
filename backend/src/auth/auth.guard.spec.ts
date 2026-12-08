// AuthGuard throws at import time if JWT_SECRET is unset (fail-fast) — set it
// before importing, matching the pattern used in trust.assess.spec.ts for
// IDENTITY_PEPPER.
process.env.JWT_SECRET = 'test-jwt-secret-fixed-2026';

import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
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

describe('AuthGuard — tokenVersion revocation (P1-04 Slice 1)', () => {
  function makeTvGuard(payload: any, dbUser: any) {
    const jwtService = { verifyAsync: jest.fn().mockResolvedValue(payload) };
    const reflector = new Reflector();
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(dbUser),
      },
    };
    const guard = new AuthGuard(jwtService as any, reflector as any, prisma as any);
    const ctx = {
      getHandler: () => {},
      getClass: () => {},
      switchToHttp: () => ({
        getRequest: () => ({ cookies: { infinity_token: 'tok' }, headers: {} }),
      }),
    } as any;
    return { guard, ctx, prisma };
  }

  it('rejects with 401 when the tv claim is stale (DB bumped after issue)', async () => {
    const { guard, ctx } = makeTvGuard(
      { sub: 'user-1', role: 'AGENT', isVerified: true, tv: 0 },
      { tokenVersion: 1 },
    );
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('passes when the tv claim matches the DB tokenVersion', async () => {
    const { guard, ctx, prisma } = makeTvGuard(
      { sub: 'user-1', role: 'AGENT', isVerified: true, tv: 2 },
      { tokenVersion: 2 },
    );
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { tokenVersion: true },
    });
  });

  it('legacy token with no tv claim passes while DB tokenVersion is 0', async () => {
    const { guard, ctx } = makeTvGuard(
      { sub: 'user-1', role: 'AGENT', isVerified: true },
      { tokenVersion: 0 },
    );
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('legacy token with no tv claim fails (401) once DB tokenVersion > 0', async () => {
    const { guard, ctx } = makeTvGuard(
      { sub: 'user-1', role: 'AGENT', isVerified: true },
      { tokenVersion: 1 },
    );
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a stale-tv ROOT_ADMIN token (check runs before the ROOT bypass)', async () => {
    const { guard, ctx } = makeTvGuard(
      { sub: 'root-1', role: 'ROOT_ADMIN', isVerified: true, tv: 0 },
      { tokenVersion: 3 },
    );
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('still bypasses verified/onboarding gates for a ROOT_ADMIN with matching tv', async () => {
    const { guard, ctx } = makeTvGuard(
      { sub: 'root-1', role: 'ROOT_ADMIN', isVerified: false, tv: 3 },
      { tokenVersion: 3 },
    );
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('rejects when the user no longer exists in the DB', async () => {
    const { guard, ctx } = makeTvGuard(
      { sub: 'gone-1', role: 'AGENT', isVerified: true, tv: 0 },
      null,
    );
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
