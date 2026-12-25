import { Prisma } from '@prisma/client';
import { LedgerService } from './ledger.service';

const D = (n: number) => new Prisma.Decimal(n);

describe('LedgerService', () => {
  const booking = { customer: { firstName: 'Salma', lastName: 'Tazi' }, car: { brand: 'Dacia', model: 'Logan', licensePlate: '1-A-6' } };
  const make = () => {
    const prisma: any = {
      payment: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'p1', amount: D(0.1), method: 'CASH', type: 'INCOME', reference: null, date: new Date('2026-06-10T10:00:00Z'), invoice: { label: null, booking } },
          { id: 'p2', amount: D(0.2), method: 'CARD', type: 'INCOME', reference: 'R7', date: new Date('2026-06-11T10:00:00Z'), invoice: { label: 'FUEL', booking } },
          { id: 'p3', amount: D(0.05), method: 'CASH', type: 'REFUND', reference: null, date: new Date('2026-06-12T10:00:00Z'), invoice: { label: null, booking } },
          // 1 July, 00:30 in Morocco: still June in UTC, and not part of this month.
          { id: 'p4', amount: D(999), method: 'CASH', type: 'INCOME', reference: null, date: new Date('2026-06-30T23:30:00Z'), invoice: { label: null, booking } },
        ]),
        findFirst: jest.fn().mockResolvedValue({ date: new Date('2026-03-05T10:00:00Z') }),
        aggregate: jest.fn().mockResolvedValue({ _count: { _all: 2 }, _sum: { amount: D(70) } }),
      },
      expense: { findMany: jest.fn().mockResolvedValue([{ id: 'e1', category: 'RENT', description: 'Office', amount: D(0.1), date: new Date('2026-06-01T09:00:00Z') }]), findFirst: jest.fn().mockResolvedValue(null) },
      maintenanceRecord: { findMany: jest.fn().mockResolvedValue([{ id: 'm1', description: 'Oil', cost: D(0.05), createdAt: new Date('2026-06-02T09:00:00Z'), car: booking.car }]), findFirst: jest.fn().mockResolvedValue(null) },
    };
    return { prisma, service: new LedgerService(prisma) };
  };

  it('puts payments, refunds, costs and repairs of one month together, exact to the cent', async () => {
    const { service, prisma } = make();
    const book = await service.month('a1', '2026-06');
    expect(book.rows.map((r) => [r.id, r.kind, r.date])).toEqual([
      ['p3', 'REFUND', '2026-06-12'],
      ['p2', 'PAYMENT', '2026-06-11'],
      ['p1', 'PAYMENT', '2026-06-10'],
      ['m1', 'REPAIR', '2026-06-02'],
      ['e1', 'COST', '2026-06-01'],
    ]);
    expect(book.totals).toEqual({ in: 0.3, refunds: 0.05, costs: 0.15, left: 0.1 });
    expect(book.first).toBe('2026-03');
    expect(book.waiting).toEqual({ count: 2, total: 70 });
    expect(book.rows[1]).toMatchObject({ title: 'Salma Tazi', car: 'Dacia Logan', plate: '1-A-6', label: 'FUEL', reference: 'R7' });
    // Every question to the database names the agency.
    expect(prisma.payment.findMany.mock.calls[0][0].where.invoice).toEqual({ agencyId: 'a1' });
    expect(prisma.expense.findMany.mock.calls[0][0].where.agencyId).toBe('a1');
    expect(prisma.maintenanceRecord.findMany.mock.calls[0][0].where.car).toEqual({ agencyId: 'a1' });
  });
});
