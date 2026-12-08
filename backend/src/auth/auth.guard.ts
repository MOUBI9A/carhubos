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
        select: { tokenVersion: true },
      });
      if (!dbUser || (dbUser.tokenVersion ?? 0) !== claimTokenVersion) {
        throw new UnauthorizedException();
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
