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
import { assertDemoMay } from './demo';
import { PrismaService } from '../prisma/prisma.service';
import { ALLOW_UNVERIFIED_KEY } from '../common/decorators/allow-unverified.decorator';
import { ALLOW_INCOMPLETE_ONBOARDING_KEY } from '../common/decorators/allow-incomplete-onboarding.decorator';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error(
    'JWT_SECRET environment variable is not set. Refusing to verify tokens with a default secret.',
  );
}

interface SessionState {
  tokenVersion: number;
  closedAt: Date | null;
  isVerified: boolean;
  agency: { deletedAt: Date | null; onboardingStatus: string; onboardingCurrentStep: number } | null;
}
/** Many requests of one page ask the same question: the answer is kept for some seconds. */
const KEEP_MS = 15_000;
const known = new Map<string, { until: number; state: SessionState }>();
/** The person was logged out everywhere, removed or changed: ask the database again. */
export const forgetSession = (userId: string) => known.delete(userId);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    @Optional() private reflector?: Reflector,
    @Optional() private prisma?: PrismaService,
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
    if (user.demo) assertDemoMay(request);
    const state = await this.stillWanted(user);
    // A founder inside an agency: when the founder is logged out everywhere, this ends too.
    if (user.isImpersonated && typeof user.impTv === 'number') await this.stillWanted({ id: user.impersonatorId, tv: user.impTv });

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

      if (!isVerified && state?.isVerified) {
        isVerified = true;
        user.isVerified = true;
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

        if (state?.agency) {
          onboardingStatus = state.agency.onboardingStatus;
          currentStep = state.agency.onboardingCurrentStep;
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

  /**
   * A signed token alone is not enough: the person may have been removed from the agency, may have
   * chosen "log out everywhere", or the agency may be closed. Then the token stops working at once
   * (on another server after at most 15 seconds).
   */
  private async stillWanted(user: { id?: string; tv?: number }): Promise<SessionState | null> {
    if (!this.prisma) return null;
    if (!user.id) throw new UnauthorizedException();
    const kept = known.get(user.id);
    let state = kept && kept.until > Date.now() ? kept.state : null;
    if (!state) {
      state = await this.prisma.user.findUnique({
        where: { id: user.id },
        select: { tokenVersion: true, closedAt: true, isVerified: true, agency: { select: { deletedAt: true, onboardingStatus: true, onboardingCurrentStep: true } } },
      });
      if (known.size > 5000) known.clear();
      // Somebody who is still signing up changes from minute to minute: always ask.
      if (state?.isVerified && (!state.agency || state.agency.onboardingStatus === 'COMPLETED')) known.set(user.id, { until: Date.now() + KEEP_MS, state });
      else known.delete(user.id);
    }
    if (!state || state.closedAt || state.agency?.deletedAt || state.tokenVersion !== (user.tv ?? 0)) {
      throw new UnauthorizedException({ code: 'SESSION_ENDED', message: 'You are logged out. Log in again.' });
    }
    return state;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    if (request.cookies && request.cookies['infinity_token']) {
      return request.cookies['infinity_token'];
    }
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
