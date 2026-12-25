import { Injectable } from '@nestjs/common';
import { dayKey } from '../analytics/day';
import { PrismaService } from '../prisma/prisma.service';

export interface LedgerRow {
  id: string;
  kind: 'PAYMENT' | 'REFUND' | 'COST' | 'REPAIR';
  /** The calendar day in Morocco. */
  date: string;
  amount: number;
  /** For costs: the kind of cost. For money of a client: how it was paid. */
  code: string;
  title: string;
  /** What the bill was for, when it was not the rental itself. */
  label: string | null;
  car: string;
  plate: string;
  reference: string | null;
}

/** The book of the agency, one month at a time: everything that came in and everything that went out. */
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async month(agencyId: string, asked?: string) {
    const month = asked ?? dayKey(new Date()).slice(0, 7);
    // One day more on both sides, because the day in Morocco is not the day in UTC; `inside` decides.
    const start = new Date(`${month}-01T00:00:00Z`);
    const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const range = { gte: new Date(start.getTime() - 86_400_000), lt: new Date(next.getTime() + 86_400_000) };
    const inside = (row: LedgerRow) => row.date.startsWith(month);
    const carOf = (car?: { brand: string; model: string; licensePlate: string } | null) => ({ car: car ? `${car.brand} ${car.model}` : '', plate: car?.licensePlate ?? '' });
    const car = { select: { brand: true, model: true, licensePlate: true } } as const;

    const [payments, costs, repairs, first, waiting] = await Promise.all([
      this.prisma.payment.findMany({
        where: { status: 'VERIFIED', date: range, invoice: { agencyId } },
        select: { id: true, amount: true, method: true, type: true, reference: true, date: true, invoice: { select: { label: true, booking: { select: { customer: { select: { firstName: true, lastName: true } }, car } } } } },
      }),
      this.prisma.expense.findMany({ where: { agencyId, date: range }, select: { id: true, category: true, description: true, amount: true, date: true } }),
      this.prisma.maintenanceRecord.findMany({ where: { status: 'COMPLETED', cost: { gt: 0 }, createdAt: range, car: { agencyId } }, select: { id: true, description: true, cost: true, createdAt: true, car } }),
      this.firstMonth(agencyId),
      this.prisma.payment.aggregate({ where: { status: 'PENDING', invoice: { agencyId } }, _count: { _all: true }, _sum: { amount: true } }),
    ]);

    const rows: LedgerRow[] = [
      ...payments.map((p): LedgerRow => {
        const booking = p.invoice.booking;
        return { id: p.id, kind: p.type === 'REFUND' ? 'REFUND' : 'PAYMENT', date: dayKey(p.date), amount: p.amount.toNumber(), code: p.method, title: `${booking?.customer?.firstName ?? ''} ${booking?.customer?.lastName ?? ''}`.trim(), label: p.invoice.label, ...carOf(booking?.car), reference: p.reference };
      }),
      ...costs.map((e): LedgerRow => ({ id: e.id, kind: 'COST', date: dayKey(e.date), amount: e.amount.toNumber(), code: e.category, title: e.description, label: null, car: '', plate: '', reference: null })),
      // Written in the workshop, paid by the agency: the same money as the other costs.
      ...repairs.map((r): LedgerRow => ({ id: r.id, kind: 'REPAIR', date: dayKey(r.createdAt), amount: r.cost.toNumber(), code: 'MAINTENANCE', title: r.description, label: null, ...carOf(r.car), reference: null })),
    ]
      .filter(inside)
      .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

    // In cents, so that 0.1 + 0.2 stays 0.3 in the book of an accountant.
    const sum = (kinds: LedgerRow['kind'][]) => rows.filter((r) => kinds.includes(r.kind)).reduce((n, r) => n + Math.round(r.amount * 100), 0) / 100;
    const moneyIn = sum(['PAYMENT']);
    const refunds = sum(['REFUND']);
    const spent = sum(['COST', 'REPAIR']);
    return { month, first, rows, totals: { in: moneyIn, refunds, costs: spent, left: Math.round((moneyIn - refunds - spent) * 100) / 100 }, waiting: { count: waiting._count._all, total: waiting._sum.amount?.toNumber() ?? 0 } };
  }

  /** How far back the arrows may go. */
  private async firstMonth(agencyId: string): Promise<string> {
    const [p, e, m] = await Promise.all([
      this.prisma.payment.findFirst({ where: { status: 'VERIFIED', invoice: { agencyId } }, orderBy: { date: 'asc' }, select: { date: true } }),
      this.prisma.expense.findFirst({ where: { agencyId }, orderBy: { date: 'asc' }, select: { date: true } }),
      this.prisma.maintenanceRecord.findFirst({ where: { status: 'COMPLETED', car: { agencyId } }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    ]);
    const days = [p?.date, e?.date, m?.createdAt, new Date()].filter((d): d is Date => !!d).map((d) => dayKey(d));
    return days.sort()[0].slice(0, 7);
  }
}
