import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateExpenseDto, UpdateExpenseDto } from './dto/expenses.dto';

@Injectable()
export class ExpensesService {
  private readonly logger = new Logger(ExpensesService.name);

  constructor(private prisma: PrismaService) {}

  async create(agencyId: string, data: CreateExpenseDto) {
    return this.prisma.expense.create({
      data: {
        category: data.category,
        description: data.description,
        amount: data.amount,
        date: data.date ? new Date(data.date) : new Date(),
        status: 'PENDING',
        agencyId,
      },
    });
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

    // F5: accumulate in Prisma.Decimal — never per-addend JS floats (that
    // returns fractional-cent artifacts). Convert the final totals to numbers
    // once, on the way out (the API interceptor already returns numbers).
    const ZERO = new Prisma.Decimal(0);
    const byCategory = expenses.reduce((acc, exp) => {
      acc[exp.category] = (acc[exp.category] ?? ZERO).plus(exp.amount);
      return acc;
    }, {} as Record<string, Prisma.Decimal>);
    const total = expenses.reduce((sum, exp) => sum.plus(exp.amount), ZERO);

    return {
      total: total.toNumber(),
      byCategory: Object.fromEntries(
        Object.entries(byCategory).map(([k, v]) => [k, v.toNumber()]),
      ),
      count: expenses.length,
    };
  }

  async update(agencyId: string, id: string, data: UpdateExpenseDto) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, agencyId },
    });

    if (!expense) {
      throw new NotFoundException('Expense not found');
    }

    return this.prisma.expense.update({
      where: { id },
      data,
    });
  }

  async remove(agencyId: string, id: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, agencyId },
    });

    if (!expense) {
      throw new NotFoundException('Expense not found');
    }

    return this.prisma.expense.delete({
      where: { id },
    });
  }
}
