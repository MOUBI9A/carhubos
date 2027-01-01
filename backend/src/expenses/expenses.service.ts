import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Expense, Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateExpenseDto, UpdateExpenseDto } from './dto/expenses.dto';

/** What the history keeps about a cost. */
const shown = (e: Expense) => ({ category: e.category, description: e.description, amount: e.amount, date: e.date, status: e.status });

@Injectable()
export class ExpensesService {
  private readonly logger = new Logger(ExpensesService.name);

  constructor(
    private prisma: PrismaService,
    private auditLogs: AuditLogsService,
  ) {}

  async create(agencyId: string, data: CreateExpenseDto, actorId: string) {
    const saved = await this.prisma.expense.create({
      data: {
        category: data.category,
        description: data.description,
        amount: data.amount,
        date: data.date ? new Date(data.date) : new Date(),
        status: 'PENDING',
        agencyId,
      },
    });
    await this.auditLogs.log(agencyId, actorId, 'ADD_EXPENSE', 'EXPENSE', saved.id, null, shown(saved));
    return saved;
  }

  async findAll(agencyId: string) {
    return this.prisma.expense.findMany({
      where: { agencyId },
      orderBy: { date: 'desc' },
    });
  }

  async getSummary(agencyId: string) {
    const expenses = await this.prisma.expense.findMany({
      where: { agencyId },
    });

    // Added as exact decimals: 0.1 + 0.2 must stay 0.3. Numbers only at the end.
    const zero = new Prisma.Decimal(0);
    const byCategory = expenses.reduce((acc, exp) => {
      acc[exp.category] = (acc[exp.category] ?? zero).plus(exp.amount);
      return acc;
    }, {} as Record<string, Prisma.Decimal>);

    const total = expenses.reduce((sum, exp) => sum.plus(exp.amount), zero);

    return {
      total: total.toNumber(),
      byCategory: Object.fromEntries(Object.entries(byCategory).map(([k, v]) => [k, v.toNumber()])),
      count: expenses.length,
    };
  }

  async update(agencyId: string, id: string, data: UpdateExpenseDto, actorId: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, agencyId },
    });

    if (!expense) {
      throw new NotFoundException('Expense not found');
    }

    const saved = await this.prisma.expense.update({
      where: { id },
      data,
    });
    await this.auditLogs.log(agencyId, actorId, 'CHANGE_EXPENSE', 'EXPENSE', id, shown(expense), shown(saved));
    return saved;
  }

  async remove(agencyId: string, id: string, actorId: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, agencyId },
    });

    if (!expense) {
      throw new NotFoundException('Expense not found');
    }

    const gone = await this.prisma.expense.delete({
      where: { id },
    });
    await this.auditLogs.log(agencyId, actorId, 'DELETE_EXPENSE', 'EXPENSE', id, shown(expense));
    return gone;
  }
}
