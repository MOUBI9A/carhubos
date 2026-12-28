import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

/** The rentals of this client appear in the account. */
export async function joinClient(db: Db, customerId: string, userId: string): Promise<void> {
  const before = await db.customer.findUnique({ where: { id: customerId }, select: { userId: true } });
  await db.customer.update({ where: { id: customerId }, data: { userId } });
  // An account that was never confirmed (a typing mistake in the email) keeps nothing.
  await db.booking.updateMany({
    where: { customerId, OR: [{ renterId: null }, ...(before?.userId && before.userId !== userId ? [{ renterId: before.userId }] : [])] },
    data: { renterId: userId },
  });
}

/**
 * The person proved that this mailbox is theirs. Every agency that wrote this email for one of its
 * clients gives its rentals to the account, and so do the requests sent before there was an account.
 */
export async function joinByEmail(db: Db, user: { id: string; email: string }): Promise<number> {
  const same = { equals: user.email, mode: 'insensitive' as const };
  const clients = await db.customer.findMany({
    where: { email: same, OR: [{ userId: null }, { user: { isVerified: false } }] },
    select: { id: true },
    take: 200,
  });
  for (const c of clients) await joinClient(db, c.id, user.id);
  await db.webRequest.updateMany({ where: { email: same, userId: null }, data: { userId: user.id } });
  return clients.length;
}

/** The confirmed account of a client, also when the agency wrote them down after they made it. */
export async function accountOf(db: Db, customer: { id: string; email: string | null; userId: string | null }): Promise<string | null> {
  if (customer.userId) return customer.userId;
  if (!customer.email) return null;
  const user = await db.user.findFirst({
    where: { email: customer.email.trim().toLowerCase(), role: 'RENTER', isVerified: true, closedAt: null },
    select: { id: true },
  });
  if (!user) return null;
  await joinClient(db, customer.id, user.id);
  return user.id;
}
