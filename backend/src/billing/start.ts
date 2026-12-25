import type { Prisma } from '@prisma/client';
import { DEFAULT_PLAN_KEY, TRIAL_PLAN_KEY } from '../common/plans';
import { DAY_MS } from './period';

/** The first plan of a new agency: everything for free until the sales are open, a free trial after that. */
export async function startSubscription(tx: Prisma.TransactionClient, agencyId: string, note: string): Promise<void> {
  const settings = await tx.platformSettings?.findUnique({ where: { id: 'main' } });
  const open = !!settings?.salesOpen;
  const key = open ? TRIAL_PLAN_KEY : DEFAULT_PLAN_KEY;
  const plan = await tx.plan.findUnique({ where: { key } });
  if (!plan) return; // Without the catalog, entitlements fall back to the beta.
  const now = new Date();
  await tx.subscription.create({
    data: {
      agencyId,
      planId: plan.id,
      status: open ? 'TRIAL' : 'ACTIVE',
      trialEndsAt: open ? new Date(now.getTime() + (settings?.trialDays ?? 14) * DAY_MS) : null,
      currentPeriodStart: now,
      note,
    },
  });
  if (open) await tx.agency.update({ where: { id: agencyId }, data: { subscriptionTier: key } });
}
