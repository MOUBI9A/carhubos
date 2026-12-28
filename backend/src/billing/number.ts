import { randomInt } from 'crypto';
import type { Prisma } from '@prisma/client';

/** CARHUB-2026-0001, 0002… without a hole: only a bill that is really made gets a number. */
export async function nextInvoiceNumber(db: Pick<Prisma.TransactionClient, 'platformInvoice'>, now = new Date()): Promise<string> {
  const start = `CARHUB-${now.getUTCFullYear()}-`;
  const last = await db.platformInvoice.findFirst({ where: { number: { startsWith: start } }, orderBy: { number: 'desc' }, select: { number: true } });
  const n = last ? Number(last.number.slice(start.length)) : 0;
  return start + String((Number.isFinite(n) ? n : 0) + 1).padStart(4, '0');
}

/** What the agency writes on the transfer: short, and no letters that look like digits. */
const CLEAR = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newReference = () => `CH-${Array.from({ length: 6 }, () => CLEAR[randomInt(CLEAR.length)]).join('')}`;
