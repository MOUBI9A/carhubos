import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { AGENCY_CAPABILITIES, PLATFORM_CAPABILITIES } from '../capabilities';
import { CAPABILITIES_KEY } from '../decorators/require-capabilities.decorator';

const PLATFORM_ONLY = new Set<string>(PLATFORM_CAPABILITIES.filter((cap) => !(AGENCY_CAPABILITIES as readonly string[]).includes(cap)));

/**
 * Fine-grained capability enforcement (see docs/PRODUCT_VISION.md §2-3 and
 * common/capabilities.ts). Runs AFTER AuthGuard, so `req.user` is populated
 * (`{ ...payload, id: sub }` incl. `agencyId` + `role`).
 *
 * Contract:
 *   - No `@RequireCapabilities` on handler/class → allow (guard is a no-op).
 *   - No authenticated user → Unauthorized.
 *   - `role === 'ROOT_ADMIN'` → allow inside an agency or for platform rights, else Not found.
 *   - Otherwise the caller's AgencyMembership for the JWT's {userId, agencyId}
 *     must exist and hold EVERY required capability, else Forbidden.
 *
 * Tenant-scoped by construction: the membership lookup is always keyed on the
 * agencyId baked into the caller's JWT — never on any request-supplied value —
 * so a caller can only ever satisfy caps within their own agency.
 */
@Injectable()
export class CapabilitiesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(
      CAPABILITIES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No capability requirement declared → nothing to enforce.
    if (!required || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new UnauthorizedException();
    }

    // The CarHub team has every right, but outside an agency there is nothing to show: without this
    // the services would look for the data of agency "null". They enter an agency from the admin pages.
    if (user.role === 'ROOT_ADMIN') {
      user.rights = new Set<string>(AGENCY_CAPABILITIES);
      if (user.agencyId || required.every((cap) => PLATFORM_ONLY.has(cap))) return true;
      throw new NotFoundException('Open an agency first.');
    }

    // A non-platform caller must have both an agency context and a membership
    // in it. Missing agencyId cannot resolve a membership → Forbidden.
    if (!user.agencyId) {
      throw new ForbiddenException('No agency membership.');
    }

    const membership = await this.prisma.agencyMembership.findUnique({
      where: {
        userId_agencyId: { userId: user.id, agencyId: user.agencyId },
      },
    });

    if (!membership) {
      throw new ForbiddenException('No agency membership.');
    }

    const held = new Set(membership.capabilities);
    // The handlers use it to leave out what this person must not see (see `mayUse`).
    user.rights = held;
    const missing = required.filter((cap) => !held.has(cap));
    if (missing.length > 0) {
      throw new ForbiddenException(
        `Missing required capability: ${missing.join(', ')}.`,
      );
    }

    return true;
  }
}
