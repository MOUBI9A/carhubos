import { ExecutionContext, NotFoundException } from '@nestjs/common';
import { AgencyContextGuard } from './agency-context.guard';

const ctx = (user: unknown): ExecutionContext =>
  ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) } as any);

describe('AgencyContextGuard', () => {
  const guard = new AgencyContextGuard();

  it('passes when the JWT carries a non-empty agencyId', () => {
    expect(
      guard.canActivate(ctx({ agencyId: 'ag-1', role: 'OWNER' }) as any),
    ).toBe(true);
  });

  it('rejects ROOT_ADMIN (agencyId null) with 404', () => {
    expect(() =>
      guard.canActivate(ctx({ agencyId: null, role: 'ROOT_ADMIN' }) as any),
    ).toThrow(NotFoundException);
  });

  it('rejects a missing/undefined agencyId with 404', () => {
    expect(() => guard.canActivate(ctx({ role: 'OWNER' }) as any)).toThrow(
      NotFoundException,
    );
    expect(() => guard.canActivate(ctx(undefined) as any)).toThrow(
      NotFoundException,
    );
  });

  it('rejects a whitespace-only agencyId with 404', () => {
    expect(() =>
      guard.canActivate(ctx({ agencyId: '   ' }) as any),
    ).toThrow(NotFoundException);
  });
});