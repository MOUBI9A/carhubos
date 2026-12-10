import { ConflictException, NotFoundException } from '@nestjs/common';
import { ContractsService } from './contracts.service';

describe('ContractsService.sign — transition + concurrency (codex finding #4)', () => {
  function make(contract: any) {
    const prisma = {
      contract: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirst: jest.fn().mockResolvedValue(contract),
      },
    };
    const svc = new ContractsService(prisma as any);
    return { svc, prisma };
  }

  it('signs a SENT contract and returns the signed contract', async () => {
    const signed = {
      id: 'c1',
      agencyId: 'ag-1',
      status: 'SIGNED',
      signatureData: 'sig-1',
      signedAt: new Date(),
    };
    const { svc, prisma } = make(signed);

    const res: any = await svc.sign('ag-1', 'c1', 'sig-1');

    expect(res).toEqual(signed);
    // The transition is conditional on SENT + agency (tenant-scoped).
    expect(prisma.contract.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'c1', agencyId: 'ag-1', status: 'SENT' },
        data: expect.objectContaining({ status: 'SIGNED', signatureData: 'sig-1' }),
      }),
    );
  });

  it('rejects signing a DRAFT contract (must be SENT first) — no write', async () => {
    const { svc, prisma } = make({ id: 'c1', agencyId: 'ag-1', status: 'DRAFT' });
    prisma.contract.updateMany.mockResolvedValue({ count: 0 });

    await expect(svc.sign('ag-1', 'c1', 'sig-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(svc.sign('ag-1', 'c1', 'sig-1')).rejects.toThrow(
      /Only a sent contract can be signed/,
    );
    // The conditional update required SENT, so DRAFT could not be signed.
    expect(prisma.contract.updateMany.mock.calls[0][0].where.status).toBe('SENT');
  });

  it('rejects a concurrent second sign (already SIGNED) and does not overwrite the signature', async () => {
    const { svc, prisma } = make({ id: 'c1', agencyId: 'ag-1', status: 'SIGNED' });
    prisma.contract.updateMany.mockResolvedValue({ count: 0 }); // 2nd sign matched 0 (already SIGNED)

    await expect(svc.sign('ag-1', 'c1', 'sig-2')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(svc.sign('ag-1', 'c1', 'sig-2')).rejects.toThrow(
      /already signed/,
    );
    // The conditional update required SENT, so the 2nd signature could not
    // overwrite the first.
    expect(prisma.contract.updateMany.mock.calls[0][0].where.status).toBe('SENT');
  });

  it('404s for an unknown/cross-agency contract (no write)', async () => {
    const { svc, prisma } = make(null);
    prisma.contract.updateMany.mockResolvedValue({ count: 0 });

    await expect(svc.sign('ag-1', 'c1', 'sig-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});