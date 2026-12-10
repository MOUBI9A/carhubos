import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { ALLOW_UNVERIFIED_KEY } from '../common/decorators/allow-unverified.decorator';
import { ALLOW_INCOMPLETE_ONBOARDING_KEY } from '../common/decorators/allow-incomplete-onboarding.decorator';
import { ALLOW_MFA_PENDING_KEY } from '../common/decorators/allow-mfa-pending.decorator';
import { PRIVILEGED_MFA_ROLES } from './mfa/totp.util';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error(
    'JWT_SECRET environment variable is not set. Refusing to verify tokens with a default secret.',
  );
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    @Optional() private reflector?: Reflector,
    // Not @Optional: token-version revocation is a security boundary, so a
    // composition without PrismaService must fail at startup, not silently
    // accept revoked tokens. (Direct unit-test construction may still pass
    // undefined explicitly; the check below then behaves as before.)
    private prisma?: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = this.extractTokenFromHeader(request);
    if (!token) {
      throw new UnauthorizedException();
    }
    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(token, {
        secret: JWT_SECRET,
      });
      // 💡 We're assigning the payload to the request object here
      // so that we can access it in our route handlers.
      // The JWT stores the user id in the standard `sub` claim — expose it
      // as `id` too, since controllers read @CurrentUser().id (e.g. as the
      // audit-log actorId, which is a required column).
      request['user'] = { ...payload, id: payload.sub };
    } catch {
      throw new UnauthorizedException();
    }

    const user = request['user'];

    // ── 0. TOKEN-VERSION REVOCATION (P1-04 Slice 1, design PR #60 §5.3 A) ──
    // Runs before the ROOT_ADMIN bypass and before the no-reflector legacy
    // shortcut: a bumped tokenVersion must revoke even privileged sessions
    // (design §5.3: guard DB-checks tokenVersion + user existence for
    // ROOT_ADMIN/OWNER; applied to all roles so logout revoke-all works
    // for every user). Cost: one indexed PK lookup per authenticated
    // request when Prisma is injected (the production DI path — PrismaModule
    // is @Global); populations are small. When no Prisma is injected
    // (legacy unit tests constructing the guard directly) the check is
    // skipped, preserving the prior stateless behaviour in those harnesses.
    // Legacy pre-deploy tokens carry no `tv` claim: treated as 0, so they
    // stay valid only while the DB value is still 0 (rollout window).
    //
    // Slice 2 widens the same lookup with the MFA columns so the MFA gate
    // below needs no second query. Mock DB rows in legacy specs that only
    // carry `tokenVersion` read as "not enrolled" (undefined fields) and
    // keep passing — enrolment state is only ever asserted from a real
    // `totpEnabledAt` timestamp.
    let dbUserForMfa: any = null;
    if (this.prisma) {
      if (!payload.sub) {
        throw new UnauthorizedException();
      }
      const claimTokenVersion =
        typeof payload.tv === 'number'
          ? payload.tv
          : typeof payload.tokenVersion === 'number'
            ? payload.tokenVersion
            : 0;
      const dbUser = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { tokenVersion: true, totpEnabledAt: true, mfaRequiredFrom: true },
      });
      if (!dbUser || (dbUser.tokenVersion ?? 0) !== claimTokenVersion) {
        throw new UnauthorizedException();
      }
      dbUserForMfa = dbUser;
      // P1-04 revocation (impersonation): the IMPERSONATOR's tokenVersion must
      // also match, so revoking the founder kills the 30m impersonation session.
      // Old tokens carry no impTv → skipped (backward-compatible).
      if (
        payload.isImpersonated &&
        typeof payload.impTv === 'number' &&
        payload.impersonatorId
      ) {
        const impersonator = await this.prisma.user.findUnique({
          where: { id: payload.impersonatorId },
          select: { tokenVersion: true },
        });
        if (
          !impersonator ||
          (impersonator.tokenVersion ?? 0) !== payload.impTv
        ) {
          throw new UnauthorizedException();
        }
      }
    }

    // ── 0b. MFA GATE (P1-04 Slice 2, design PR #60 §1.3/§4/§5.2) ──────────
    // Runs BEFORE the ROOT_ADMIN bypass and before the no-reflector legacy
    // shortcut (fail closed on missing/false claims — design §1.3 warns
    // against copying the `=== false` undefined-claim hole), but AFTER the
    // token-version check above.
    //
    // - Challenge tokens (`mfaPending: true`, minted by password login for
    //   enrolled / enrolment-required privileged users) are accepted ONLY
    //   on @AllowMfaPending routes (MFA enrol/verify, /auth/me, logout);
    //   anywhere else → 403 MFA_REQUIRED (design §4 Phase 2).
    // - Full tokens presented for a user the DB says is TOTP-enrolled must
    //   carry `mfaSatisfied` (or legacy `mfaVerified`); missing/false →
    //   403 MFA_REQUIRED. This also closes the other minting paths
    //   (register / verify-email / exit-impersonation) for enrolled users.
    // - OWNER grace deadline passed while unenrolled (persisted
    //   `mfaRequiredFrom` in the DB) → 403 MFA_REQUIRED on normal routes.
    //   ROOT_ADMIN has no grace (deadline is login-enforced enrolment,
    //   see totp.util isMfaEnrollmentRequired).
    // - Impersonation tokens are exempt: the impersonated session is the
    //   TARGET's, minted by an already-authenticated ROOT session; making
    //   it MFA-satisfiable would require target-factor ceremony. The
    //   caller-side requirement (MFA-verified ROOT to START) is design
    //   §5.5/Slice 6 hardening, not this slice.
    // When no Prisma is injected the DB enrolment state is unknown, so
    // only the claim-based challenge rejection applies (legacy harness).
    const allowMfaPending = this.reflector
      ? this.reflector.getAllAndOverride<boolean>(ALLOW_MFA_PENDING_KEY, [
          context.getHandler(),
          context.getClass(),
        ])
      : false;
    if (payload.mfaPending === true) {
      if (!allowMfaPending) {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          message: 'MFA verification required. Complete the second factor to access this resource.',
          code: 'MFA_REQUIRED',
        });
      }
      return true;
    }
    if (!payload.isImpersonated && dbUserForMfa) {
      const mfaSatisfied = payload.mfaSatisfied === true || payload.mfaVerified === true;
      if (!mfaSatisfied) {
        const totpEnabled = !!dbUserForMfa.totpEnabledAt;
        const graceExpired =
          !totpEnabled &&
          (PRIVILEGED_MFA_ROLES as readonly string[]).includes(payload.role ?? '') &&
          !!dbUserForMfa.mfaRequiredFrom &&
          Date.now() >= new Date(dbUserForMfa.mfaRequiredFrom).getTime();
        if (totpEnabled || graceExpired) {
          throw new ForbiddenException({
            statusCode: 403,
            error: 'Forbidden',
            message: 'MFA verification required. Complete the second factor to access this resource.',
            code: 'MFA_REQUIRED',
          });
        }
      }
    }

    // If no reflector is provided (e.g. legacy unit tests without Nest DI context), allow
    if (!this.reflector) {
      return true;
    }

    // Platform founder bypasses all agency-level email and onboarding gates
    if (user.role === 'ROOT_ADMIN') {
      return true;
    }

    // ── 1. EMAIL VERIFICATION GATE ──────────────────────────────────────────
    const allowUnverified = this.reflector.getAllAndOverride<boolean>(
      ALLOW_UNVERIFIED_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!allowUnverified) {
      // Check verified state (JWT claim or DB fallback if session is older than verification)
      let isVerified = user.isVerified;

      if (!isVerified && this.prisma) {
        const dbUser = await this.prisma.user.findUnique({
          where: { id: user.id },
          select: { isVerified: true },
        });
        if (dbUser?.isVerified) {
          isVerified = true;
          user.isVerified = true;
        }
      }

      if (isVerified === false) {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          message: 'Email verification required. Please verify your email to access this resource.',
          code: 'EMAIL_VERIFICATION_REQUIRED',
        });
      }
    }

    // ── 2. MANDATORY OWNER ONBOARDING GATE ──────────────────────────────────
    // Applies strictly to OWNER role who has an agency registered.
    // Employees, renters, and admins are never locked in owner onboarding.
    if (user.role === 'OWNER' && user.agencyId) {
      const allowIncomplete = this.reflector.getAllAndOverride<boolean>(
        ALLOW_INCOMPLETE_ONBOARDING_KEY,
        [context.getHandler(), context.getClass()],
      );

      if (!allowIncomplete) {
        let onboardingStatus = user.onboardingStatus;
        let currentStep = user.onboardingCurrentStep || 1;

        if (this.prisma) {
          const agency = await this.prisma.agency.findUnique({
            where: { id: user.agencyId },
            select: { onboardingStatus: true, onboardingCurrentStep: true },
          });
          if (agency) {
            onboardingStatus = agency.onboardingStatus;
            currentStep = agency.onboardingCurrentStep;
          }
        }

        if (onboardingStatus && onboardingStatus !== 'COMPLETED') {
          throw new ForbiddenException({
            statusCode: 403,
            error: 'Forbidden',
            message: 'Agency onboarding incomplete. Please finish onboarding to access product features.',
            code: 'ONBOARDING_INCOMPLETE',
            onboardingCurrentStep: currentStep,
          });
        }
      }
    }

    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    if (request.cookies && request.cookies['infinity_token']) {
      return request.cookies['infinity_token'];
    }
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
