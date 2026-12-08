import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AuditLogsController } from './audit-logs.controller';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { CAPABILITIES_KEY } from '../common/decorators/require-capabilities.decorator';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import {
  AGENCY_CAPABILITIES,
  ROLE_PRESETS,
} from '../common/capabilities';

/**
 * P1-05: AuditLogsController was Roles-only (@Roles OWNER/MANAGER/ROOT_ADMIN
 * with no CapabilitiesGuard), so a MANAGER whose membership custom caps had
 * reports.view revoked still passed on role alone. findAll must now require
 * reports.view. Default OWNER/MANAGER presets already hold reports.view, so
 * legitimate flows are unchanged; ROOT_ADMIN bypasses in CapabilitiesGuard.
 */
describe('AuditLogsController authorization gates', () => {
  const proto = AuditLogsController.prototype as any;

  it('registers AuthGuard, RolesGuard and CapabilitiesGuard', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, AuditLogsController),
    ).toEqual([AuthGuard, RolesGuard, CapabilitiesGuard]);
  });

  it('keeps the OWNER/MANAGER/ROOT_ADMIN role gate', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AuditLogsController)).toEqual([
      'OWNER',
      'MANAGER',
      'ROOT_ADMIN',
    ]);
  });

  it('findAll requires the reports.view capability', () => {
    expect(Reflect.getMetadata(CAPABILITIES_KEY, proto.findAll)).toEqual([
      'reports.view',
    ]);
  });

  it('reports.view exists in AGENCY_CAPABILITIES and in OWNER/MANAGER presets', () => {
    expect(AGENCY_CAPABILITIES).toContain('reports.view');
    expect(ROLE_PRESETS.OWNER).toContain('reports.view');
    expect(ROLE_PRESETS.MANAGER).toContain('reports.view');
  });
});
