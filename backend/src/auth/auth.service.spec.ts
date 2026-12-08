process.env.JWT_SECRET = 'test-jwt-secret-fixed-2026';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ConflictException } from '@nestjs/common';
import { AuthService } from './auth.service';
import * as bcrypt from 'bcryptjs';
import { RegisterDto } from './dto/auth.dto';

/**
 * Regression tests for the Phase 0 register() fix: privilege-escalation
 * (self-assigning a platform/staff role) and tenant-hijack (joining an
 * existing agency by id) must both be structurally impossible, not just
 * "usually" blocked.
 */
describe('RegisterDto — DTO-level privilege boundary', () => {
  const base = { email: 'a@b.com', password: 'longenough1', name: 'A B' };

  it('has no agencyId field at all — joining an existing agency cannot be requested', () => {
    // forbidNonWhitelisted (global ValidationPipe) rejects any property not
    // declared on the DTO class. Structurally proving the class has no
    // agencyId property is the source-level guarantee that backs that pipe
    // config for this endpoint specifically.
    expect(Object.getOwnPropertyNames(new RegisterDto())).not.toContain(
      'agencyId',
    );
  });

  it.each(['ROOT_ADMIN', 'MANAGER'])(
    'rejects role=%s at validation time',
    async (role) => {
      const dto = plainToInstance(RegisterDto, { ...base, role });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'role')).toBe(true);
    },
  );

  it.each(['OWNER', 'AGENT', 'RENTER'])('accepts role=%s', async (role) => {
    const dto = plainToInstance(RegisterDto, { ...base, role });
    const errors = await validate(dto);
    expect(errors.find((e) => e.property === 'role')).toBeUndefined();
  });
});

describe('AuthService.register — service-level behavior', () => {
  function makeTx(overrides: any = {}) {
    return {
      agency: { create: jest.fn().mockResolvedValue({ id: 'agency-1' }) },
      plan: { findUnique: jest.fn().mockResolvedValue(null) }, // beta plan not seeded — best-effort skip
      subscription: { create: jest.fn() },
      user: { create: jest.fn() },
      agencyMembership: { create: jest.fn() },
      emailVerificationToken: { create: jest.fn() },
      ...overrides,
    };
  }

  function makeService(
    tx: ReturnType<typeof makeTx>,
    existingUser: any = null,
  ) {
    const usersService = {
      findOneByEmail: jest.fn().mockResolvedValue(existingUser),
    };
    const jwtService = { signAsync: jest.fn().mockResolvedValue('signed-jwt') };
    const prisma = { $transaction: jest.fn((cb: any) => cb(tx)) };
    return new AuthService(
      usersService as any,
      jwtService as any,
      prisma as any,
    );
  }

  it('rejects registration when the email already exists', async () => {
    const tx = makeTx();
    const svc = makeService(tx, { id: 'existing' });

    await expect(
      svc.register({
        email: 'a@b.com',
        password: 'longenough1',
        name: 'A',
      } as any),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('creating an agency seeds an OWNER AgencyMembership regardless of the requested role', async () => {
    const tx = makeTx();
    tx.user.create.mockResolvedValue({
      id: 'u1',
      email: 'a@b.com',
      agencyId: 'agency-1',
    });
    const svc = makeService(tx);

    await svc.register({
      email: 'a@b.com',
      password: 'longenough1',
      name: 'A',
      agencyName: 'New Agency',
    });

    expect(tx.agencyMembership.create).toHaveBeenCalledTimes(1);
    const membershipArg = tx.agencyMembership.create.mock.calls[0][0].data;
    expect(membershipArg).toMatchObject({
      userId: 'u1',
      agencyId: 'agency-1',
      rolePreset: 'OWNER',
    });

    // The new agency's id is the only agencyId ever used — never a
    // client-supplied one (RegisterDto has no such field to begin with).
    const userArg = tx.user.create.mock.calls[0][0].data;
    expect(userArg.agencyId).toBe('agency-1');
  });

  it('registering without agencyName creates no agency and no membership', async () => {
    const tx = makeTx();
    tx.user.create.mockResolvedValue({
      id: 'u2',
      email: 'a@b.com',
      agencyId: undefined,
    });
    const svc = makeService(tx);

    await svc.register({
      email: 'a@b.com',
      password: 'longenough1',
      name: 'A',
    });

    expect(tx.agency.create).not.toHaveBeenCalled();
    expect(tx.agencyMembership.create).not.toHaveBeenCalled();
    const userArg = tx.user.create.mock.calls[0][0].data;
    expect(userArg.agencyId).toBeUndefined();
    expect(userArg.role).toBe('AGENT'); // default with no agency and no explicit role
  });
});

describe('AuthService.deleteAccount — compliant account deletion', () => {
  it('rejects deletion if user does not exist', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const svc = new AuthService({} as any, {} as any, prisma as any);
    await expect(
      svc.deleteAccount('missing-id', 'password123'),
    ).rejects.toThrow('User not found');
  });

  it('rejects deletion for ROOT_ADMIN platform administrators', async () => {
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'root', role: 'ROOT_ADMIN' }),
      },
    };
    const svc = new AuthService({} as any, {} as any, prisma as any);
    await expect(svc.deleteAccount('root', 'password123')).rejects.toThrow(
      'Platform administrator accounts cannot be deleted through this endpoint.',
    );
  });

  it('rejects deletion if password confirmation does not match', async () => {
    const hashedPassword = await bcrypt.hash('realpassword123', 10);
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({
            id: 'u1',
            role: 'RENTER',
            password: hashedPassword,
          }),
      },
    };
    const svc = new AuthService({} as any, {} as any, prisma as any);
    await expect(svc.deleteAccount('u1', 'wrongpassword')).rejects.toThrow(
      'Invalid password confirmation.',
    );
  });

  it('rejects agency OWNER deletion if active rentals exist', async () => {
    const hashedPassword = await bcrypt.hash('mypassword123', 10);
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({
            id: 'owner-1',
            role: 'OWNER',
            agencyId: 'ag-1',
            password: hashedPassword,
          }),
      },
      booking: { count: jest.fn().mockResolvedValue(2) },
    };
    const svc = new AuthService({} as any, {} as any, prisma as any);
    await expect(svc.deleteAccount('owner-1', 'mypassword123')).rejects.toThrow(
      'Cannot delete agency account while 2 active or confirmed rental(s) exist.',
    );
  });

  it('anonymizes user data and revokes consent upon valid deletion', async () => {
    const hashedPassword = await bcrypt.hash('mypassword123', 10);
    const tx = {
      emailVerificationToken: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      consentGrant: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      renterDocument: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      agency: { update: jest.fn() },
      user: { update: jest.fn().mockResolvedValue({ id: 'renter-1' }) },
    };
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({
            id: 'renter-1',
            role: 'RENTER',
            agencyId: null,
            password: hashedPassword,
          }),
      },
      booking: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn((cb: any) => cb(tx)),
    };
    const svc = new AuthService({} as any, {} as any, prisma as any);
    const result = await svc.deleteAccount(
      'renter-1',
      'mypassword123',
      'No longer need account',
    );

    expect(result.success).toBe(true);
    expect(tx.consentGrant.updateMany).toHaveBeenCalledWith({
      where: { grantorUserId: 'renter-1' },
      data: { status: 'REVOKED' },
    });
    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'renter-1' },
        data: expect.objectContaining({
          name: 'Utilisateur Supprimé',
          isVerified: false,
          // P1-04 Slice 1: scrub also revokes outstanding sessions.
          tokenVersion: { increment: 1 },
        }),
      }),
    );
  });

  it('audit beforeState carries role + reason only — never the email or name (R-11)', async () => {
    const hashedPassword = await bcrypt.hash('mypassword123', 10);
    const tx = {
      emailVerificationToken: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      consentGrant: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      renterDocument: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      agency: { update: jest.fn() },
      user: { update: jest.fn().mockResolvedValue({ id: 'u-agency' }) },
    };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u-agency',
          email: 'victim-secret@example.com',
          name: 'Victim SecretName',
          role: 'RENTER',
          agencyId: 'ag-1',
          password: hashedPassword,
        }),
      },
      booking: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn((cb: any) => cb(tx)),
    };
    const auditLogs = { log: jest.fn().mockResolvedValue({ id: 'audit-1' }) };
    const svc = new AuthService(
      {} as any,
      {} as any,
      prisma as any,
      undefined,
      auditLogs as any,
    );

    await svc.deleteAccount('u-agency', 'mypassword123', 'account no longer needed');

    expect(auditLogs.log).toHaveBeenCalledTimes(1);
    const beforeState = auditLogs.log.mock.calls[0][5];
    expect(beforeState).toEqual({
      role: 'RENTER',
      reason: 'account no longer needed',
    });
    expect(JSON.stringify(beforeState)).not.toContain('victim-secret@example.com');
    expect(JSON.stringify(beforeState)).not.toContain('Victim SecretName');
  });
});

describe('AuthService.logout — tokenVersion bump (P1-04 Slice 1)', () => {
  it('increments tokenVersion and writes a USER_LOGGED_OUT audit row', async () => {
    const auditLogs = { log: jest.fn().mockResolvedValue({ id: 'audit-1' }) };
    const prisma = {
      user: {
        update: jest
          .fn()
          .mockResolvedValue({ id: 'u1', agencyId: 'agency-1', tokenVersion: 3 }),
      },
    };
    const svc = new AuthService(
      {} as any,
      {} as any,
      prisma as any,
      undefined,
      auditLogs as any,
    );

    const result = await svc.logout('u1');

    expect(result).toEqual({ success: true });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { tokenVersion: { increment: 1 } },
    });
    expect(auditLogs.log).toHaveBeenCalledWith(
      'agency-1',
      'u1',
      'USER_LOGGED_OUT',
      'USER',
      'u1',
      { tokenVersion: 2 },
      { tokenVersion: 3, revokedAllSessions: true },
    );
  });

  it('still bumps for an agency-less user and skips the audit row (no FK agency)', async () => {
    const auditLogs = { log: jest.fn() };
    const prisma = {
      user: {
        update: jest
          .fn()
          .mockResolvedValue({ id: 'root-1', agencyId: null, tokenVersion: 1 }),
      },
    };
    const svc = new AuthService(
      {} as any,
      {} as any,
      prisma as any,
      undefined,
      auditLogs as any,
    );

    await svc.logout('root-1');

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'root-1' },
      data: { tokenVersion: { increment: 1 } },
    });
    expect(auditLogs.log).not.toHaveBeenCalled();
  });

  it('works when no audit service is injected', async () => {
    const prisma = {
      user: {
        update: jest
          .fn()
          .mockResolvedValue({ id: 'u9', agencyId: 'agency-1', tokenVersion: 5 }),
      },
    };
    const svc = new AuthService({} as any, {} as any, prisma as any);

    await expect(svc.logout('u9')).resolves.toEqual({ success: true });
  });
});

describe('AuthService.login — MFA second step (P1-04 Slice 2)', () => {
  async function makeLoginSvc(userOverrides: any = {}) {
    const hashedPassword = await bcrypt.hash('password1234', 10);
    const user = {
      id: 'u1',
      email: 'owner@example.com',
      password: hashedPassword,
      name: 'Olivia Owner',
      role: 'OWNER',
      agencyId: null,
      isVerified: true,
      tokenVersion: 2,
      totpSecretEncrypted: null,
      totpEnabledAt: null,
      totpLastUsedStep: null,
      totpFailedAttempts: 0,
      totpLockedUntil: null,
      mfaRequiredFrom: null,
      ...userOverrides,
    };
    const usersService = {
      findOneByEmail: jest.fn().mockResolvedValue(user),
    };
    const jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed-token'),
    };
    const prisma = {
      agency: { findFirst: jest.fn().mockResolvedValue(null) },
      user: { update: jest.fn().mockResolvedValue({ id: 'u1' }) },
    };
    const svc = new AuthService(
      usersService as any,
      jwtService as any,
      prisma as any,
    );
    return { svc, jwtService, prisma, user };
  }

  const loginDto = { email: 'owner@example.com', password: 'password1234' };

  it('enrolled OWNER gets a 10-minute challenge token, not a full session', async () => {
    const { svc, jwtService } = await makeLoginSvc({
      totpEnabledAt: new Date('2026-12-01T00:00:00Z'),
      totpSecretEncrypted: 'v1.x.y.z',
    });

    const result: any = await svc.login(loginDto as any);

    expect(result.mfaRequired).toBe(true);
    expect(result.mfaEnrolled).toBe(true);
    expect(result.mfaChallengeToken).toBe('signed-token');
    expect(result.access_token).toBe('signed-token');
    expect(jwtService.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: 'u1',
        tv: 2,
        mfaPending: true,
        mfaRequired: true,
      }),
      { expiresIn: '10m' },
    );
    expect(jwtService.signAsync.mock.calls[0][0]).not.toHaveProperty(
      'mfaSatisfied',
    );
  });

  it('unenrolled ROOT_ADMIN gets a challenge token immediately (no grace)', async () => {
    const { svc, prisma } = await makeLoginSvc({ role: 'ROOT_ADMIN' });

    const result: any = await svc.login(loginDto as any);

    expect(result.mfaRequired).toBe(true);
    expect(result.mfaEnrolled).toBe(false);
    // ROOT_ADMIN does not arm a grace anchor.
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('unenrolled OWNER with no anchor yet: arms +30d anchor and issues a full in-grace session', async () => {
    const before = Date.now();
    const { svc, prisma, jwtService } = await makeLoginSvc({ role: 'OWNER' });

    const result: any = await svc.login(loginDto as any);

    expect(result.mfaRequired).toBeUndefined();
    expect(result.access_token).toBe('signed-token');
    expect(jwtService.signAsync.mock.calls[0][0]).toMatchObject({
      tv: 2,
      mfaSatisfied: false,
    });
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    const anchor = prisma.user.update.mock.calls[0][0].data.mfaRequiredFrom;
    expect(anchor).toBeInstanceOf(Date);
    const days = (anchor.getTime() - before) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThanOrEqual(29.99);
    expect(days).toBeLessThan(30.01);
    expect(result.mfaRequiredFrom).toBe(anchor.toISOString());
  });

  it('OWNER inside an armed grace window keeps a full session', async () => {
    const { svc } = await makeLoginSvc({
      role: 'OWNER',
      mfaRequiredFrom: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
    });

    const result: any = await svc.login(loginDto as any);

    expect(result.mfaRequired).toBeUndefined();
    expect(result.mfaGraceEndsAt).toBeDefined();
  });

  it('OWNER past the grace deadline gets a challenge token (grace enforcement)', async () => {
    const { svc } = await makeLoginSvc({
      role: 'OWNER',
      mfaRequiredFrom: new Date(Date.now() - 1000),
    });

    const result: any = await svc.login(loginDto as any);

    expect(result.mfaRequired).toBe(true);
    expect(result.mfaEnrolled).toBe(false);
  });

  it('non-privileged users are unaffected (full session, no MFA fields)', async () => {
    const { svc, jwtService } = await makeLoginSvc({ role: 'AGENT' });

    const result: any = await svc.login(loginDto as any);

    expect(result.mfaRequired).toBeUndefined();
    expect(result.access_token).toBe('signed-token');
    expect(jwtService.signAsync.mock.calls[0][0]).not.toHaveProperty(
      'mfaPending',
    );
  });

  it('wrong password still yields no token for privileged users', async () => {
    const { svc, jwtService } = await makeLoginSvc({
      totpEnabledAt: new Date(),
      totpSecretEncrypted: 'v1.x.y.z',
    });

    await expect(
      svc.login({ email: 'owner@example.com', password: 'wrong-password' } as any),
    ).rejects.toThrow('Invalid credentials');
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });
});
