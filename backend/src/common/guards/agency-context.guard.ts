import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';

/**
 * Fail-closed tenant-scope guard. Runs AFTER AuthGuard (populates req.user) and
 * CapabilitiesGuard (which deliberately bypasses for ROOT_ADMIN). Rejects any
 * request whose JWT carries no non-empty agencyId — e.g. ROOT_ADMIN — so
 * tenant-scoped services never receive a null/undefined agencyId into a
 * non-nullable Prisma column. Previously that produced a 500
 * (PrismaClientValidationError) on null, or a cross-tenant leak if the claim
 * were dropped as `undefined`. Mirrors the fail-closed pattern in
 * guardian-pdf/guardian services (404 when agencyId is not a non-empty string).
 */
@Injectable()
export class AgencyContextGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const agencyId: unknown = request.user?.agencyId;
    if (typeof agencyId !== 'string' || !agencyId.trim()) {
      throw new NotFoundException('Not found.');
    }
    return true;
  }
}