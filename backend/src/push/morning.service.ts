import { Injectable } from '@nestjs/common';
import type { EmailLocale } from '../email/verification-email';
import { PrismaService } from '../prisma/prisma.service';
import { RefusalLogsService } from '../refusal-logs/refusal-logs.service';
import { PushService } from './push.service';

export interface Day {
  leaving: number;
  back: number;
  late: number;
  requests: number;
  unpaid: number;
  /** Clients of the waiting list who can have a car now. */
  waiting?: number;
}
const NOTHING: Day = { leaving: 0, back: 0, late: 0, requests: 0, unpaid: 0 };

/** One line that fits on a locked phone. Only what is not zero. */
export function dayText(d: Day, locale: EmailLocale): string {
  const waiting = d.waiting ?? 0;
  const some = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
  if (locale === 'ar') {
    const line = (n: number, word: string) => (n ? [`${word}: ${n}`] : []);
    return [...line(d.leaving, 'سيارات تخرج'), ...line(d.back, 'سيارات تعود'), ...line(d.late, 'سيارات متأخرة'), ...line(d.requests, 'طلبات تنتظر'), ...line(waiting, 'زبناء ينتظرون وتوجد سيارة'), ...line(d.unpaid, 'زبناء لم يدفعوا')].join('، ');
  }
  if (locale === 'fr') {
    return [...some(d.leaving, 'départ', 'départs'), ...some(d.back, 'retour', 'retours'), ...some(d.late, 'voiture en retard', 'voitures en retard'), ...some(d.requests, 'demande attend', 'demandes attendent'), ...some(waiting, 'client en attente peut avoir une voiture', 'clients en attente peuvent avoir une voiture'), ...some(d.unpaid, 'client doit payer', 'clients doivent payer')].join(', ');
  }
  return [...some(d.leaving, 'car leaves', 'cars leave'), ...some(d.back, 'car comes back', 'cars come back'), ...some(d.late, 'car is late', 'cars are late'), ...some(d.requests, 'request waits', 'requests wait'), ...some(waiting, 'waiting client can have a car', 'waiting clients can have a car'), ...some(d.unpaid, 'client has to pay', 'clients have to pay')].join(', ');
}

/** "3 cars leave, 1 comes back": on the phones of the team, once each morning, and never when there is nothing. */
@Injectable()
export class MorningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    private readonly waitingList: RefusalLogsService,
  ) {}

  async daily(now = new Date()): Promise<number> {
    const team = await this.prisma.user.findMany({
      where: { role: { in: ['OWNER', 'MANAGER', 'AGENT'] }, closedAt: null, agencyId: { not: null }, agency: { status: 'ACTIVE', deletedAt: null }, pushDevices: { some: {} } },
      select: { id: true, role: true, agencyId: true },
      take: 5000,
    });
    if (!team.length) return 0;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(now);
    const agencies = [...new Set(team.map((m) => m.agencyId as string))];
    const rows = await this.prisma.$queryRaw<({ id: string } & Record<keyof Day, bigint>)[]>`
      SELECT a."id",
        (SELECT count(*) FROM "Booking" b WHERE b."agencyId" = a."id" AND b."status" = 'APPROVED' AND b."startDate"::date = ${today}::date) AS "leaving",
        (SELECT count(*) FROM "Booking" b WHERE b."agencyId" = a."id" AND b."status" = 'ACTIVE' AND b."endDate"::date = ${today}::date) AS "back",
        (SELECT count(*) FROM "Booking" b WHERE b."agencyId" = a."id" AND b."status" = 'OVERDUE') AS "late",
        (SELECT count(*) FROM "WebRequest" r WHERE r."agencyId" = a."id" AND r."status" = 'NEW' AND r."startDate"::date >= ${today}::date) AS "requests",
        (SELECT count(DISTINCT b."customerId") FROM "Invoice" i JOIN "Booking" b ON b."id" = i."bookingId" AND b."status" = 'COMPLETED' WHERE i."agencyId" = a."id" AND i."status" IN ('DUE', 'PARTIAL')) AS "unpaid"
      FROM "Agency" a WHERE a."id" = ANY(${agencies})`;
    const days = new Map(rows.map((r) => [r.id, { leaving: Number(r.leaving), back: Number(r.back), late: Number(r.late), requests: Number(r.requests), unpaid: Number(r.unpaid) }]));

    let told = 0;
    for (const id of agencies) {
      const day = { ...(days.get(id) ?? NOTHING), waiting: await this.waitingList.canBeCalled(id) };
      // What clients owe is for the owner and the managers.
      for (const [people, d] of [
        [team.filter((m) => m.agencyId === id && m.role !== 'AGENT'), day],
        [team.filter((m) => m.agencyId === id && m.role === 'AGENT'), { ...day, unpaid: 0 }],
      ] as const) {
        if (!people.length || !Object.values(d).some(Boolean)) continue;
        told += await this.push.send(people.map((p) => p.id), { type: 'MORNING', title: 'Your day', bodyIn: (locale) => dayText(d, locale), relatedId: today });
      }
    }
    return told;
  }
}
