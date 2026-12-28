import { Injectable, Logger } from '@nestjs/common';
import { dayKey } from '../analytics/day';
import { PrismaService } from '../prisma/prisma.service';

const DAY_MS = 86_400_000;

/** The dates that make a day at the agency. Papers of the platform (plans, invoices with a number) never move. */
const BY_AGENCY: Record<string, string[]> = {
  Booking: ['startDate', 'endDate', 'leftAt', 'backAt', 'createdAt'],
  Invoice: ['createdAt'],
  Expense: ['date', 'createdAt'],
  RefusalLog: ['requestedStartDate', 'requestedEndDate', 'createdAt'],
  Accident: ['occurredAt', 'createdAt'],
  TrafficFine: ['happenedAt', 'createdAt'],
  Task: ['dueDate', 'createdAt'],
  WorkOrder: ['scheduledAt', 'startedAt', 'completedAt', 'verifiedAt', 'invoicedAt', 'createdAt'],
  WebRequest: ['startDate', 'endDate', 'handledAt', 'createdAt'],
  ExtensionRequest: ['oldEndDate', 'newEndDate', 'decidedAt', 'createdAt'],
  ConsentGrant: ['requestedAt', 'approvedAt', 'revokedAt', 'expiresAt', 'createdAt'],
  AuditLog: ['createdAt'],
  // Client care: there is always somebody with a birthday in the next days.
  Customer: ['birthDate'],
  Campaign: ['until', 'createdAt'],
  ClientGift: ['until', 'createdAt'],
  ClientContact: ['ends', 'doneAt', 'createdAt'],
};
const BY_CAR: Record<string, string[]> = {
  CarDocument: ['issueDate', 'expiryDate'],
  Inspection: ['createdAt'],
  MaintenanceRecord: ['createdAt'],
};

const moved = (columns: string[]) => columns.map((c) => `"${c}" = t."${c}" + make_interval(days => $2::int)`).join(', ');

/** $1 = the agency, $2 = the number of days. Names come only from the lists above, never from a person. */
export const DEMO_MOVES: string[] = [
  ...Object.entries(BY_AGENCY).map(([table, columns]) => `UPDATE "${table}" t SET ${moved(columns)} WHERE t."agencyId" = $1`),
  ...Object.entries(BY_CAR).map(([table, columns]) => `UPDATE "${table}" t SET ${moved(columns)} FROM "Car" c WHERE c."id" = t."carId" AND c."agencyId" = $1`),
  `UPDATE "Payment" t SET ${moved(['date', 'createdAt'])} FROM "Invoice" i WHERE i."id" = t."invoiceId" AND i."agencyId" = $1`,
];

/** Keeps the example agencies on today: a demo opened next month still shows a normal day. */
@Injectable()
export class DemoService {
  private readonly logger = new Logger(DemoService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Safe to call often: each day is moved once. Never throws, a demo must not stop real work. */
  async fresh(agencyId?: string): Promise<number> {
    const today = new Date(`${dayKey(new Date())}T00:00:00Z`);
    let done = 0;
    try {
      const old = await this.prisma.agency.findMany({
        where: { isDemo: true, deletedAt: null, demoDay: { lt: today }, ...(agencyId ? { id: agencyId } : {}) },
        select: { id: true, demoDay: true },
      });
      for (const agency of old) if (await this.move(agency.id, agency.demoDay as Date, today)) done++;
    } catch (err) {
      this.logger.error(`The example agencies were not moved: ${(err as Error).message}`);
    }
    return done;
  }

  private move(id: string, from: Date, today: Date): Promise<boolean> {
    const days = Math.round((today.getTime() - from.getTime()) / DAY_MS);
    return this.prisma.$transaction(
      async (tx) => {
        // Two visitors at the same moment: only the first one moves the dates.
        const mine = await tx.agency.updateMany({ where: { id, isDemo: true, demoDay: from }, data: { demoDay: today } });
        if (!mine.count) return false;
        for (const sql of DEMO_MOVES) await tx.$executeRawUnsafe(sql, id, days);
        return true;
      },
      { timeout: 20_000 },
    );
  }
}
