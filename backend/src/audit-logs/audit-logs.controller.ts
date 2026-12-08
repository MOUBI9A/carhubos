import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuditLogsService } from './audit-logs.service';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

/**
 * Agency audit trail — read-only, but it exposes sensitive oversight (price
 * changes, staff-management, blacklist actions). That's a management-level
 * concern, so it's restricted to OWNER/MANAGER (+ ROOT_ADMIN) via role rather
 * than a granular capability (no fitting existing capability, and a new one would
 * need a re-seed). This closes finding #13's gap where the previous bare
 * `@UseGuards(AuthGuard)` let any authenticated agency user — incl. AGENT and
 * even a RENTER portal account — read the whole trail.
 *
 * P1-05: additionally requires `reports.view` (CapabilitiesGuard) so a
 * MANAGER whose per-member capability set had reports.view revoked is
 * actually denied, instead of passing on role alone. Default OWNER/MANAGER
 * presets already hold reports.view, so legitimate flows are unchanged.
 */
@Controller('audit-logs')
@UseGuards(AuthGuard, RolesGuard, CapabilitiesGuard)
@Roles('OWNER', 'MANAGER', 'ROOT_ADMIN')
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Get()
  @RequireCapabilities('reports.view')
  findAll(@CurrentUser() user: any) {
    return this.auditLogsService.findAll(user.agencyId);
  }
}
