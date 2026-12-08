import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import {
  PRIVILEGED_MFA_ROLES,
  buildOtpauthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecretBase32,
  getMfaLockoutMinutes,
  getMfaMaxFailedAttempts,
  hashRecoveryCode,
  isMfaLockedOut,
  isTotpEnabled,
  normalizeRecoveryCode,
  verifyTotpCode,
} from './totp.util';

/**
 * P1-04 Slice 2 — TOTP MFA (design PR #60 §5.2/§5.4/§5.6; founder
 * decisions 2026-12-08: factor=TOTP, OWNER grace=30d).
 *
 * Flow: password login issues a short-lived challenge token
 * (`mfaPending`, 10 min — AuthService.login) for enrolled or
 * enrolment-required privileged users; this service enrols
 * (start → confirm with a live code) and verifies second factors
 * (TOTP or single-use recovery code) in exchange for a full session
 * carrying `mfaSatisfied`/`mfaVerified` + the current `tv` claim.
 *
 * Security invariants:
 * - TOTP secrets are stored only as AES-256-GCM ciphertext
 *   (see totp.util.ts for key derivation + rotation caveat).
 * - Recovery codes are shown once at enrolment-confirm and stored
 *   only as SHA-256 hashes (hashToken precedent).
 * - Replay: a matched TOTP step is persisted (`totpLastUsedStep`);
 *   codes at or below it are rejected inside the ±1 window.
 * - Brute force: per-user failure counter with lockout
 *   (MFA_MAX_FAILED_ATTEMPTS, default 5 → MFA_LOCKOUT_MINUTES,
 *   default 15), on top of route throttling (design §5.2 step 3).
 * - Audit (§5.6): MFA_ENROLLED / MFA_VERIFIED / MFA_FAILED /
 *   MFA_RECOVERY_CODE_USED — never codes, secrets or tokens.
 *   Agency-less users (ROOT_ADMIN) skip the AuditLog row because
 *   AuditLog.agencyId is a required FK (logout precedent, Slice 1).
 */
@Injectable()
export class MfaService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    @Optional() private auditLogs?: AuditLogsService,
  ) {}

  private assertPrivileged(user: any) {
    if (!(PRIVILEGED_MFA_ROLES as readonly string[]).includes(user.role)) {
      throw new ForbiddenException(
        'MFA enrollment is only available for ROOT_ADMIN and OWNER accounts.',
      );
    }
  }

  private assertNotLocked(user: any, now: Date) {
    if (isMfaLockedOut(user, now)) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        message: 'Too many failed MFA attempts. Try again later.',
        code: 'MFA_LOCKED',
      });
    }
  }

  private async audit(user: any, action: string, before: any, after: any) {
    if (!this.auditLogs || !user.agencyId) {
      return;
    }
    await this.auditLogs.log(user.agencyId, user.id, action, 'USER', user.id, before, after);
  }

  /** Count a failed attempt; lock the account after N consecutive failures. */
  private async recordFailure(user: any, now: Date): Promise<boolean> {
    const attempts = (user.totpFailedAttempts ?? 0) + 1;
    const maxAttempts = getMfaMaxFailedAttempts();
    const locked = attempts >= maxAttempts;
    const lockedUntil = locked
      ? new Date(now.getTime() + getMfaLockoutMinutes() * 60 * 1000)
      : null;
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        totpFailedAttempts: locked ? 0 : attempts,
        totpLockedUntil: lockedUntil,
      },
    });
    await this.audit(
      user,
      'MFA_FAILED',
      { totpFailedAttempts: attempts - 1 },
      { totpFailedAttempts: attempts, lockedUntil: lockedUntil?.toISOString() ?? null, locked },
    );
    return locked;
  }

  private decryptSecret(user: any): string {
    try {
      return decryptTotpSecret(user.totpSecretEncrypted);
    } catch {
      // Key rotation without MFA_ENCRYPTION_KEY pinning (see totp.util.ts)
      // or a corrupted row: fail closed with an actionable message, never
      // fall back to accepting codes against an undecryptable secret.
      throw new BadRequestException(
        'MFA enrollment is unreadable (encryption key changed?). Please re-enroll via the break-glass procedure.',
      );
    }
  }

  /**
   * Mint a full session after a satisfied second factor. Mirrors
   * AuthService.issueSessionForUser's payload, plus the MFA claims the
   * guard requires for enrolled users. NOT used by the password-only
   * paths, so email verification alone can never mint an
   * MFA-satisfied privileged session.
   */
  private async mintFullSession(user: any) {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      agencyId: user.agencyId,
      isVerified: user.isVerified,
      onboardingStatus: user.agency?.onboardingStatus,
      // P1-04 Slice 1 token-version claim.
      tv: user.tokenVersion ?? 0,
      // P1-04 Slice 2: second factor satisfied (design §4 Phase 1 step 3
      // names this `mfaVerified`; both spellings are minted and the guard
      // accepts either).
      mfaSatisfied: true,
      mfaVerified: true,
    };
    return {
      access_token: await this.jwtService.signAsync(payload),
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        agencyId: user.agencyId,
        isVerified: user.isVerified,
        onboardingStatus: user.agency?.onboardingStatus,
        onboardingCurrentStep: user.agency?.onboardingCurrentStep,
      },
    };
  }

  /** POST /auth/mfa/enrol — generate a pending secret, return URI + copy secret. */
  async startEnrollment(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { agency: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found.');
    }
    this.assertPrivileged(user);
    if (isTotpEnabled(user)) {
      // Rotation/regeneration is intentionally not in this slice: the
      // design's regeneration path (§5.4, fresh factor + password) and
      // break-glass reset are follow-up slices. Refusing here keeps a
      // started-but-unconfirmed rotation from bricking the account.
      throw new ConflictException(
        'TOTP is already enrolled for this account. Re-enrollment/rotation is not available in this slice.',
      );
    }

    const secret = generateTotpSecretBase32();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        totpSecretEncrypted: encryptTotpSecret(secret),
        totpEnabledAt: null,
        totpLastUsedStep: null,
        totpFailedAttempts: 0,
        totpLockedUntil: null,
      },
    });

    return {
      secret,
      otpauthUri: buildOtpauthUri({ secretBase32: secret, account: user.email }),
      // QR rendering is deferred to the frontend slice (design §5.2
      // mentions a QR data URL; zero-new-dependency constraint keeps
      // this slice secret-string-only).
      mfaEnrolled: false,
    };
  }

  /**
   * POST /auth/mfa/enrol/confirm — a live code proves the authenticator
   * holds the secret before enrolment is enabled (design §5.2 step 2),
   * and mints the single-use recovery-code set (shown once, here).
   */
  async confirmEnrollment(userId: string, rawCode: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { agency: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found.');
    }
    this.assertPrivileged(user);
    if (isTotpEnabled(user)) {
      throw new ConflictException('TOTP is already enrolled for this account.');
    }
    if (!user.totpSecretEncrypted) {
      throw new BadRequestException(
        'MFA enrollment has not been started. Call POST /auth/mfa/enrol first.',
      );
    }
    const now = new Date();
    this.assertNotLocked(user, now);

    const matched = verifyTotpCode({
      secretBase32: this.decryptSecret(user),
      code: rawCode,
      lastUsedStep: null,
    });
    if (!matched) {
      await this.recordFailure(user, now);
      throw new UnauthorizedException('Invalid MFA code.');
    }

    const recoveryCodes = generateRecoveryCodes();
    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: {
          totpEnabledAt: now,
          totpLastUsedStep: matched.matchedStep,
          totpLastUsedAt: now,
          totpFailedAttempts: 0,
          totpLockedUntil: null,
        },
      });
      // Regeneration semantics (design §5.4): a confirm replaces any
      // previous recovery-code set wholesale.
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.mfaRecoveryCode.createMany({
        data: recoveryCodes.map((code) => ({
          userId: user.id,
          codeHash: hashRecoveryCode(code),
        })),
      });
      return updatedUser;
    });

    await this.audit(
      user,
      'MFA_ENROLLED',
      { totpEnabledAt: null },
      { totpEnabledAt: now.toISOString(), recoveryCodeCount: recoveryCodes.length },
    );

    const session = await this.mintFullSession({ ...user, ...updated });
    return {
      ...session,
      mfaEnrolled: true,
      // Plaintext recovery codes: returned exactly once (this response).
      recoveryCodes,
    };
  }

  /**
   * POST /auth/mfa/verify — second step after password login. Accepts a
   * 6-digit TOTP code or a single-use recovery code; on success returns
   * a full session (the controller sets it as the session cookie).
   */
  async verify(userId: string, rawCode: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { agency: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found.');
    }
    this.assertPrivileged(user);
    if (!isTotpEnabled(user)) {
      throw new BadRequestException(
        'MFA is not enrolled for this account. Complete enrollment first.',
      );
    }
    const now = new Date();
    this.assertNotLocked(user, now);

    const normalized = normalizeRecoveryCode(rawCode ?? '');
    const isTotpShape = /^\d{6}$/.test(normalized);

    if (isTotpShape) {
      const matched = verifyTotpCode({
        secretBase32: this.decryptSecret(user),
        code: normalized,
        lastUsedStep: user.totpLastUsedStep ?? null,
      });
      if (!matched) {
        await this.recordFailure(user, now);
        throw new UnauthorizedException('Invalid MFA code.');
      }
      const updated = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          totpLastUsedStep: matched.matchedStep,
          totpLastUsedAt: now,
          totpFailedAttempts: 0,
          totpLockedUntil: null,
        },
      });
      await this.audit(user, 'MFA_VERIFIED', {}, { method: 'TOTP' });
      return this.mintFullSession({ ...user, ...updated });
    }

    // Recovery-code path (§5.4): hashed lookup, atomic single-use consume.
    const codeHash = hashRecoveryCode(normalized);
    const record = await this.prisma.mfaRecoveryCode.findFirst({
      where: { userId: user.id, codeHash, usedAt: null },
    });
    if (!record) {
      await this.recordFailure(user, now);
      throw new UnauthorizedException('Invalid MFA code.');
    }
    const consumed = await this.prisma.mfaRecoveryCode.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    });
    if (!consumed || consumed.count === 0) {
      // Lost a consume race — treat exactly like a wrong code.
      await this.recordFailure(user, now);
      throw new UnauthorizedException('Invalid MFA code.');
    }

    // Design §5.3: recovery-code use bumps tokenVersion (revoke-all) so a
    // code used because the authenticator was lost also kills any other
    // outstanding sessions. Minted AFTER the bump, with the new `tv`.
    const newTokenVersion = (user.tokenVersion ?? 0) + 1;
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        tokenVersion: newTokenVersion,
        totpFailedAttempts: 0,
        totpLockedUntil: null,
        totpLastUsedAt: now,
      },
    });
    await this.audit(user, 'MFA_RECOVERY_CODE_USED', {}, { tokenVersion: newTokenVersion });
    return this.mintFullSession({ ...user, ...updated });
  }
}
