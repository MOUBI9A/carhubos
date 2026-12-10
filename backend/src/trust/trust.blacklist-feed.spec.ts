process.env.IDENTITY_PEPPER = 'test-pepper-fixed-2026';

import { TrustService } from './trust.service';

describe('TrustService.listBlacklist — reporter-only free-text details (codex finding #5)', () => {
  const entry = (overrides: any = {}) => ({
    id: 'e1',
    reason: 'FRAUD',
    severity: 'HIGH',
    details: 'John Doe, phone +212600000000, stole vehicle X', // reporter free text (PII)
    status: 'ACTIVE',
    agency: { id: 'agency-a', name: 'Agency A', city: 'Casablanca' },
    identity: { identityMasked: 'AB12***', identityType: 'CIN', globalScore: 80 },
    createdAt: new Date(),
    ...overrides,
  });

  function make(entries: any[]) {
    const prisma = { blacklistEntry: { findMany: jest.fn().mockResolvedValue(entries) } };
    const svc = new TrustService(prisma as any);
    return { svc, prisma };
  }

  it('the reporting agency sees the full free-text details', async () => {
    const { svc } = make([entry()]); // reporter = agency-a
    const res = await svc.listBlacklist('agency-a');
    expect(res[0].details).toBe('John Doe, phone +212600000000, stole vehicle X');
  });

  it('other agencies get the structured reason, not the free text (no PII leak)', async () => {
    const { svc } = make([entry()]); // reporter = agency-a
    const res = await svc.listBlacklist('agency-b'); // a different agency
    expect(res[0].details).toBe('FRAUD'); // the structured reason, not the free text
    expect(res[0].details).not.toContain('+212');
    expect(res[0].details).not.toContain('John Doe');
  });
});