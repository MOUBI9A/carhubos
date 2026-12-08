// Encryption key source is read lazily at call time.
process.env.JWT_SECRET = 'test-jwt-secret-fixed-2026';
delete process.env.MFA_ENCRYPTION_KEY;
delete process.env.MFA_MAX_FAILED_ATTEMPTS;
delete process.env.MFA_LOCKOUT_MINUTES;

import { MfaService } from './mfa.service';
import {
  encryptTotpSecret,
  generateTotpCode,
  hashRecoveryCode,
} from './totp.util';

/**
 * P1-04 Slice 2 — MfaService enrol/confirm/verify against an in-memory
 * fake Prisma (user row + recovery-code table mutated by the service's
 * own update calls, so replay/lockout state transitions are exercised
 * end-to-end through the service logic).
 */
function makeFakePrisma(initialUser: any) {
  const state = {
    user: { ...initialUser },
    recoveryCodes: [] as any[],
  };
  const applyUserUpdate = (data: any) => {
    Object.assign(state.user, data);
    return { ...state.user };
  };
  const tx = {
    user: {
      update: jest.fn(async ({ data }: any) => applyUserUpdate(data)),
    },
    mfaRecoveryCode: {
      deleteMany: jest.fn(async () => {
        const count = state.recoveryCodes.length;
        state.recoveryCodes = [];
        return { count };
      }),
      createMany: jest.fn(async ({ data }: any) => {
        for (const row of data) {
          state.recoveryCodes.push({
            id: `rc-${state.recoveryCodes.length + 1}`,
            usedAt: null,
            createdAt: new Date(),
            ...row,
          });
        }
        return { count: data.length };
      }),
    },
  };
  const prisma: any = {
    user: {
      findUnique: jest.fn(async () => ({
        ...state.user,
        agency: state.user.agency ?? null,
      })),
      update: jest.fn(async ({ data }: any) => applyUserUpdate(data)),
    },
    mfaRecoveryCode: {
      findFirst: jest.fn(async ({ where }: any) => {
        const found = state.recoveryCodes.find(
          (r) =>
            r.userId === where.userId &&
            r.codeHash === where.codeHash &&
            r.usedAt === null,
        );
        return found ? { ...found } : null;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const row of state.recoveryCodes) {
          if (row.id === where.id && row.usedAt === null) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return { count };
      }),
      deleteMany: tx.mfaRecoveryCode.deleteMany,
      createMany: tx.mfaRecoveryCode.createMany,
    },
    $transaction: jest.fn(async (cb: any) => cb(tx)),
  };
  return { prisma, state, tx };
}

function makeService(prisma: any, auditLogs?: any) {
  const jwtService = {
    signAsync: jest.fn().mockResolvedValue('full-jwt'),
  };
  const svc = new MfaService(
    prisma,
    jwtService as any,
    auditLogs ?? { log: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
  );
  return { svc, jwtService };
}

function baseUser(overrides: any = {}) {
  return {
    id: 'owner-1',
    email: 'owner@example.com',
    name: 'Olivia Owner',
    role: 'OWNER',
    agencyId: 'agency-1',
    isVerified: true,
    tokenVersion: 2,
    totpSecretEncrypted: null,
    totpEnabledAt: null,
    totpLastUsedStep: null,
    totpLastUsedAt: null,
    totpFailedAttempts: 0,
    totpLockedUntil: null,
    mfaRequiredFrom: null,
    agency: {
      id: 'agency-1',
      onboardingStatus: 'COMPLETED',
      onboardingCurrentStep: 3,
    },
    ...overrides,
  };
}

const validCodeFor = (secretBase32: string) =>
  generateTotpCode(secretBase32, { nowMs: Date.now() });

describe('MfaService.startEnrollment', () => {
  it('returns secret + otpauth URI and stores only ciphertext', async () => {
    const { prisma, state } = makeFakePrisma(baseUser());
    const { svc } = makeService(prisma);

    const result = await svc.startEnrollment('owner-1');

    expect(result.mfaEnrolled).toBe(false);
    expect(result.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(result.otpauthUri).toContain(`secret=${result.secret}`);
    expect(result.otpauthUri).toContain('otpauth://totp/');
    expect(state.user.totpSecretEncrypted).toMatch(/^v1\./);
    expect(state.user.totpSecretEncrypted).not.toContain(result.secret);
    expect(state.user.totpEnabledAt).toBeNull();
  });

  it('rejects non-privileged roles', async () => {
    const { prisma } = makeFakePrisma(baseUser({ role: 'AGENT' }));
    const { svc } = makeService(prisma);
    await expect(svc.startEnrollment('owner-1')).rejects.toThrow(
      'only available for ROOT_ADMIN and OWNER',
    );
  });

  it('rejects users who are already enrolled (rotation deferred)', async () => {
    const { prisma } = makeFakePrisma(
      baseUser({ totpEnabledAt: new Date(), totpSecretEncrypted: 'v1.x.y.z' }),
    );
    const { svc } = makeService(prisma);
    await expect(svc.startEnrollment('owner-1')).rejects.toThrow(
      'already enrolled',
    );
  });
});

describe('MfaService.confirmEnrollment', () => {
  it('wrong code does not enable and counts a failure', async () => {
    const { prisma, state } = makeFakePrisma(
      baseUser({ totpSecretEncrypted: encryptTotpSecret('JBSWY3DPEHPK3PXP') }),
    );
    const { svc } = makeService(prisma);

    await expect(svc.confirmEnrollment('owner-1', '000000')).rejects.toThrow(
      'Invalid MFA code.',
    );
    expect(state.user.totpEnabledAt).toBeNull();
    expect(state.user.totpFailedAttempts).toBe(1);
  });

  it('live code enables, stores hashed recovery codes, returns them once, mints full session', async () => {
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const { prisma, state } = makeFakePrisma(
      baseUser({ totpSecretEncrypted: encryptTotpSecret(secret) }),
    );
    const auditLogs = { log: jest.fn().mockResolvedValue({ id: 'a1' }) };
    const { svc, jwtService } = makeService(prisma, auditLogs);

    const result = await svc.confirmEnrollment('owner-1', validCodeFor(secret));

    expect(result.mfaEnrolled).toBe(true);
    expect(result.access_token).toBe('full-jwt');
    expect(result.recoveryCodes).toHaveLength(10);
    expect(state.user.totpEnabledAt).toBeInstanceOf(Date);
    expect(state.user.totpFailedAttempts).toBe(0);
    // Stored recovery rows are hashes only — never the plaintext codes.
    expect(state.recoveryCodes).toHaveLength(10);
    const storedHashes = state.recoveryCodes.map((r) => r.codeHash);
    for (const code of result.recoveryCodes) {
      expect(storedHashes).toContain(hashRecoveryCode(code));
      expect(storedHashes).not.toContain(code);
    }
    // Full session carries the MFA claims + current tv.
    const payload = jwtService.signAsync.mock.calls[0][0];
    expect(payload).toMatchObject({
      sub: 'owner-1',
      tv: 2,
      mfaSatisfied: true,
      mfaVerified: true,
    });
    // Audit: enrolled event, and it never leaks code/secret material.
    expect(auditLogs.log).toHaveBeenCalledWith(
      'agency-1',
      'owner-1',
      'MFA_ENROLLED',
      'USER',
      'owner-1',
      expect.anything(),
      expect.anything(),
    );
    const auditJson = JSON.stringify(auditLogs.log.mock.calls);
    expect(auditJson).not.toContain(secret);
    for (const code of result.recoveryCodes) {
      expect(auditJson).not.toContain(code);
    }
  });

  it('confirm before start is rejected', async () => {
    const { prisma } = makeFakePrisma(baseUser());
    const { svc } = makeService(prisma);
    await expect(svc.confirmEnrollment('owner-1', '123456')).rejects.toThrow(
      'has not been started',
    );
  });
});

describe('MfaService.verify', () => {
  const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

  function enrolledSetup(overrides: any = {}) {
    return makeFakePrisma(
      baseUser({
        totpSecretEncrypted: encryptTotpSecret(secret),
        totpEnabledAt: new Date('2026-12-01T00:00:00Z'),
        ...overrides,
      }),
    );
  }

  it('correct TOTP code mints a full session and records the step', async () => {
    const { prisma, state } = enrolledSetup();
    const { svc, jwtService } = makeService(prisma);
    const stepBefore = Math.floor(Date.now() / 1000 / 30);

    const result = await svc.verify('owner-1', validCodeFor(secret));

    expect(result.access_token).toBe('full-jwt');
    expect(jwtService.signAsync.mock.calls[0][0]).toMatchObject({
      mfaSatisfied: true,
      tv: 2,
    });
    expect(state.user.totpLastUsedStep).toBeGreaterThanOrEqual(stepBefore);
    expect(state.user.totpLastUsedStep).toBeLessThanOrEqual(stepBefore + 1);
    expect(state.user.totpFailedAttempts).toBe(0);
  });

  it('replaying the same code (same step) is rejected', async () => {
    const { prisma } = enrolledSetup();
    const { svc } = makeService(prisma);
    const code = validCodeFor(secret);

    await expect(svc.verify('owner-1', code)).resolves.toBeDefined();
    await expect(svc.verify('owner-1', code)).rejects.toThrow(
      'Invalid MFA code.',
    );
  });

  it('wrong codes increment failures and lock after the max', async () => {
    const { prisma, state } = enrolledSetup();
    const { svc } = makeService(prisma);

    for (let i = 0; i < 5; i++) {
      await expect(svc.verify('owner-1', '000000')).rejects.toThrow(
        'Invalid MFA code.',
      );
    }
    expect(state.user.totpLockedUntil).toBeInstanceOf(Date);
    expect(state.user.totpLockedUntil.getTime()).toBeGreaterThan(Date.now());

    // Even the CORRECT code is refused while locked out.
    await expect(svc.verify('owner-1', validCodeFor(secret))).rejects.toMatchObject({
      response: { code: 'MFA_LOCKED' },
    });
  });

  it('verify before enrolment is rejected', async () => {
    const { prisma } = makeFakePrisma(baseUser());
    const { svc } = makeService(prisma);
    await expect(svc.verify('owner-1', '123456')).rejects.toThrow(
      'not enrolled',
    );
  });

  it('recovery code logs in once (single-use), bumps tokenVersion, second use fails', async () => {
    const { prisma, state } = enrolledSetup();
    const plaintext = 'ABCD-EFGH';
    state.recoveryCodes.push({
      id: 'rc-1',
      userId: 'owner-1',
      codeHash: hashRecoveryCode(plaintext),
      usedAt: null,
      createdAt: new Date(),
    });
    const auditLogs = { log: jest.fn().mockResolvedValue({ id: 'a1' }) };
    const { svc, jwtService } = makeService(prisma, auditLogs);

    // Dash-less, lowercase submission normalizes to the same code.
    const result = await svc.verify('owner-1', 'abcdefgh');

    expect(result.access_token).toBe('full-jwt');
    expect(state.recoveryCodes[0].usedAt).toBeInstanceOf(Date);
    // Recovery use revokes other sessions: tv bumped 2 → 3, minted after.
    expect(state.user.tokenVersion).toBe(3);
    expect(jwtService.signAsync.mock.calls[0][0]).toMatchObject({ tv: 3 });
    expect(
      auditLogs.log.mock.calls.some((c) => c[2] === 'MFA_RECOVERY_CODE_USED'),
    ).toBe(true);
    // The recovery code itself never reaches the audit log.
    expect(JSON.stringify(auditLogs.log.mock.calls)).not.toContain('ABCD');

    await expect(svc.verify('owner-1', plaintext)).rejects.toThrow(
      'Invalid MFA code.',
    );
  });
});
