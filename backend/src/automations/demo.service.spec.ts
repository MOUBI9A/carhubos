import { dayKey, shiftDay } from '../analytics/day';
import { DEMO_MOVES, DemoService } from './demo.service';

describe('the example agencies stay on today', () => {
  const today = dayKey(new Date());
  const at = (key: string) => new Date(`${key}T00:00:00Z`);

  function build(old: Array<{ id: string; demoDay: Date }>, claimed = 1) {
    const tx = { agency: { updateMany: jest.fn().mockResolvedValue({ count: claimed }) }, $executeRawUnsafe: jest.fn().mockResolvedValue(1) };
    const prisma = { agency: { findMany: jest.fn().mockResolvedValue(old) }, $transaction: jest.fn((job: (t: typeof tx) => unknown) => job(tx)) };
    return { tx, prisma, service: new DemoService(prisma as never) };
  }

  it('looks only at example agencies that are behind', async () => {
    const { prisma, service } = build([]);
    expect(await service.fresh('a1')).toBe(0);
    expect(prisma.agency.findMany.mock.calls[0][0].where).toEqual({ isDemo: true, deletedAt: null, demoDay: { lt: at(today) }, id: 'a1' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('moves every date by the same number of days', async () => {
    const { tx, service } = build([{ id: 'a1', demoDay: at(shiftDay(today, -9)) }]);
    expect(await service.fresh()).toBe(1);
    expect(tx.agency.updateMany.mock.calls[0][0]).toEqual({ where: { id: 'a1', isDemo: true, demoDay: at(shiftDay(today, -9)) }, data: { demoDay: at(today) } });
    expect(tx.$executeRawUnsafe).toHaveBeenCalledTimes(DEMO_MOVES.length);
    for (const call of tx.$executeRawUnsafe.mock.calls) expect(call.slice(1)).toEqual(['a1', 9]);
  });

  it('does nothing when another visitor was first', async () => {
    const { tx, service } = build([{ id: 'a1', demoDay: at(shiftDay(today, -1)) }], 0);
    expect(await service.fresh()).toBe(0);
    expect(tx.$executeRawUnsafe).not.toHaveBeenCalled();
  });

  it('never stops the rest of the work', async () => {
    const { prisma, service } = build([]);
    prisma.agency.findMany.mockRejectedValue(new Error('no database'));
    expect(await service.fresh()).toBe(0);
  });

  it('touches one agency at a time, always', () => {
    for (const sql of DEMO_MOVES) expect(sql).toMatch(/"agencyId" = \$1$/);
  });
});
