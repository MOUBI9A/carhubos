import 'reflect-metadata';
import { TrustController } from './trust.controller';
import { CAPABILITIES_KEY } from '../common/decorators/require-capabilities.decorator';
import { ROLES_KEY } from '../common/decorators/roles.decorator';

/**
 * P1-05 prep (founder-directed): assess/reviews/blacklist-list were open to
 * any authenticated user because RolesGuard is a no-op without @Roles and no
 * CapabilitiesGuard was registered. They must now require trust.report —
 * held by OWNER/MANAGER/AGENT presets (capabilities.ts) but not by RENTER
 * or membership-less tokens. Blacklist writes keep their MANAGER/OWNER gate.
 */
describe('TrustController authorization gates', () => {
  const proto = TrustController.prototype as any;

  it.each(['assess', 'createReview', 'listBlacklist'])(
    '%s requires the trust.report capability',
    (handler) => {
      expect(Reflect.getMetadata(CAPABILITIES_KEY, proto[handler])).toEqual([
        'trust.report',
      ]);
    },
  );

  it('blacklist create/lift keep the MANAGER/OWNER role gate', () => {
    expect(Reflect.getMetadata(ROLES_KEY, proto.createBlacklist)).toEqual(
      expect.arrayContaining(['MANAGER', 'OWNER']),
    );
    expect(Reflect.getMetadata(ROLES_KEY, proto.lift)).toEqual(
      expect.arrayContaining(['MANAGER', 'OWNER']),
    );
  });

  it('backfill stays ROOT_ADMIN-only and ungated by agency capabilities', () => {
    expect(Reflect.getMetadata(ROLES_KEY, proto.backfill)).toEqual([
      'ROOT_ADMIN',
    ]);
    expect(Reflect.getMetadata(CAPABILITIES_KEY, proto.backfill)).toBeUndefined();
  });
});
