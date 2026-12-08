import 'reflect-metadata';
import { WorkOrdersController } from './work-orders.controller';
import { CAPABILITIES_KEY } from '../common/decorators/require-capabilities.decorator';
import { AGENCY_CAPABILITIES } from '../common/capabilities';

/**
 * Regression guard (P1-05 prep): getApprovalShareLink previously required
 * 'work_order.view', which does not exist in AGENCY_CAPABILITIES — no
 * non-ROOT_ADMIN member could ever hold it, dead-ending the route. Every
 * capability referenced here must exist in the catalog.
 */
describe('WorkOrdersController capability gates', () => {
  const proto = WorkOrdersController.prototype as any;
  const handlers = [
    'findAll',
    'getOperationalMetrics',
    'downloadPdf',
    'findOne',
    'create',
    'updateStatus',
    'recordVerification',
    'getApprovalShareLink',
  ];

  it.each(handlers)('%s only requires catalogued capabilities', (handler) => {
    const caps: string[] = Reflect.getMetadata(CAPABILITIES_KEY, proto[handler]);
    expect(caps?.length).toBeGreaterThan(0);
    for (const cap of caps) {
      expect(AGENCY_CAPABILITIES as readonly string[]).toContain(cap);
    }
  });

  it('share-link aligns with sibling work_order.manage routes', () => {
    expect(
      Reflect.getMetadata(CAPABILITIES_KEY, proto.getApprovalShareLink),
    ).toEqual(['work_order.manage']);
  });
});
